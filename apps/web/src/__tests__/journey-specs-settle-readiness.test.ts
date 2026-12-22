/**
 * FU-E2E-SETTLE-READINESS: a journey step that reads page state once (a count,
 * a text, a branch) after settle() or a navigation first waits, web-first, for
 * the screen's own loaded state.
 *
 * settle() (e2e/journeys/journey-helpers.ts) is `networkidle` plus a fixed
 * wait. It is not a page-loaded signal: `networkidle` can resolve before a
 * client page sends its first API read (RND-E2E-G9-DESKTOP's network trace),
 * so a read right after it can see the loading state. An absence check then
 * passes on a page that has drawn nothing, a branch skips the step it guards,
 * and a presence check fails for no product reason.
 * docs/reconstruction/rnd/RND-E2E-SETTLE-READINESS.md holds the census.
 *
 * Two kinds of case, in the style of journey-specs-a-f.test.ts and
 * journey-specs-g-l.test.ts:
 *   - the readiness helpers in journey-helpers.ts: each waits with a web-first
 *     assertion for its screen's own loaded state, and none catches its
 *     failure or sleeps, so a screen that never loads fails there;
 *   - each AT-RISK step the census found, pinned in its spec's source: its
 *     wait stands between the step's last navigation and its read, so a later
 *     edit cannot quietly drop it.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const WEB = path.resolve(__dirname, "../..");
const JOURNEYS = path.join(WEB, "e2e/journeys");
const APP = path.join(WEB, "src");

/**
 * What would swallow a wait's failure between a step's navigation and its read: a `try`/`catch`, a rejection handler
 * (`.catch(`, `.then(`), or a `toPass` (which retries, and is itself then caught). `return` is not banned: B4's
 * `listings()` returns its counts.
 */
const SWALLOW = /\bcatch\b|\btry\b|toPass\(|\.then\(/;

/** In a readiness helper: anything that could skip a wait (an early return, a condition) or swallow its failure. */
const SKIP_OR_SWALLOW = /\breturn\b|\bif\s*\(|\btry\b|\bcatch\b|\.then\(/;

/** In a readiness helper: a short-circuit or a ternary, which can skip a wait as an `if (` would. */
const SHORT_CIRCUIT = /&&|\|\||\?\s*[^.\s]/;

/** An expect (or expect.poll) that is not awaited: it floats, and the read after it runs on whatever is drawn. */
const UNAWAITED_EXPECT = /(?<!await )\bexpect(\.poll)?(\?\.)?\(/;

/**
 * In a helper's body (after its signature): a nested function (an arrow, `function`, an async method shorthand, a
 * class), which could hold awaited waits and be fired un-awaited.
 */
const NESTED_FUNCTION = /=>|\bfunction\b|\basync\b|\bclass\b/;

/** One `expect(…)` call in a source: where it starts, whether it is awaited, its arguments, and the matcher called on it. */
type ExpectCall = { at: number; awaited: boolean; args: string; matcher: string | null };

/**
 * Every `expect(`, `expect.<x>(` and `expect?.(` in `src`, each matched to its closing parenthesis (parentheses are
 * counted, not statements split: a matcher deleted with its `;` leaves ASI joining the line to the next wait, and a
 * `;` split would then see the next wait's matcher). `matcher` is the call made immediately after the closing
 * parenthesis (`.toHaveCount(0)`, `.not.toBeVisible()`), or null when there is none or it is not called.
 */
function expectCalls(src: string): ExpectCall[] {
  const calls: ExpectCall[] = [];
  for (const m of src.matchAll(/\bexpect(?:\.\w+)?(?:\?\.)?\(/g)) {
    const open = m.index! + m[0].length - 1;
    const close = closing(src, open);
    const name = src.slice(close + 1).match(/^\s*((?:\.not)?\.to[A-Z]\w*)\(/);
    let matcher: string | null = null;
    if (name) {
      const mOpen = close + 1 + name[0].length - 1;
      matcher = `${name[1]}(${src.slice(mOpen + 1, closing(src, mOpen))})`;
    }
    calls.push({ at: m.index!, awaited: /await\s+$/.test(src.slice(Math.max(0, m.index! - 8), m.index!)), args: src.slice(open + 1, close), matcher });
  }
  return calls;
}

/** The index of the parenthesis that closes the one at `open` (parentheses counted; the end of `src` if none). */
function closing(src: string, open: number): number {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")" && --depth === 0) return i;
  }
  return src.length;
}

/** The expects with no matcher called right after their closing parenthesis: they assert nothing. */
function danglingExpects(src: string): string[] {
  return expectCalls(src)
    .filter((c) => c.matcher === null)
    .map((c) => c.args);
}

/**
 * Where `src` awaits exactly `matcher` on an expect whose own arguments match `subject`, or -1. Anchored to that one
 * call: a deleted matcher cannot borrow the next wait's, and `.toHaveCount(0)` swapped for `.toBeTruthy()` (which
 * passes at once) does not match.
 */
function waitAt(src: string, subject: RegExp, matcher: string): number {
  const call = expectCalls(src).find((c) => c.awaited && subject.test(c.args.trim()) && c.matcher === matcher);
  return call ? call.at : -1;
}

/**
 * Every position where `src` awaits `matcher` on `subject`, or `[]` if none match OR if ANY expect call matching
 * `subject` is un-awaited or calls a different matcher (FU-E2E-SETTLE-STEP-RESCOPE, N19).
 */
function allWaitsAt(src: string, subject: RegExp, matcher: string): number[] {
  const matching = expectCalls(src).filter((c) => subject.test(c.args.trim()));
  if (matching.length === 0) return [];
  if (!matching.every((c) => c.awaited && c.matcher === matcher)) return [];
  return matching.map((c) => c.at);
}

/**
 * In a step's slice: a wrapper that runs an awaited wait without being awaited itself (an un-awaited test.step, an
 * async IIFE, a `void`ed call, Promise.allSettled or race). A bare `void` is not matched: pickItem's `Promise<void>`.
 */
const FLOATING_WRAPPER = /(?<!await )test\.step\(|\bvoid\s+[\w(]|(?<!await )\(async\b|allSettled|\brace\(/;

/** A journeys source with its comments removed (a wait named only in a comment does not count). */
function code(file: string): string {
  return fs
    .readFileSync(path.join(JOURNEYS, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
}

/** The source of one exported function of journey-helpers.ts, to the next top-level declaration. */
function helper(name: string): string {
  const src = code("journey-helpers.ts");
  const start = src.indexOf(`export async function ${name}(`);
  expect(start, `journey-helpers.ts exports ${name}`).toBeGreaterThanOrEqual(0);
  const rest = src.slice(start + 1);
  const end = rest.search(/\n(export |const |function |async function |\/\/ ──)/);
  return end < 0 ? rest : rest.slice(0, end);
}

/** What starts a screen in a step: a navigation, settle, Money's door, or the enclosing helper. */
const BOUNDARY = /settle\(|\.goto\(|\.reload\(|openMoney\(|async function /g;

/**
 * The code between the step's last boundary (navigation, settle, or the start of the helper it sits in) and `read`,
 * a unique snippet of the read. A wait for the screen must stand there.
 */
function beforeRead(file: string, read: string): string {
  const src = code(file);
  const at = src.indexOf(read);
  expect(at, `${file} has the read ${JSON.stringify(read)}`).toBeGreaterThanOrEqual(0);
  expect(src.indexOf(read, at + 1), `${file}: ${JSON.stringify(read)} is unique`).toBe(-1);
  let from = -1;
  for (const m of src.slice(0, at).matchAll(BOUNDARY)) from = m.index!;
  expect(from, `${file}: a navigation or settle before ${JSON.stringify(read)}`).toBeGreaterThanOrEqual(0);
  return src.slice(from, at);
}

// ── the readiness helpers ──

const HELPERS = [
  "expectTodayLoaded",
  "expectStorePageLoaded",
  "expectMoneyOverviewLoaded",
  "expectMoneyInLoaded",
  "expectYourPageLoaded",
  "expectQuotesTabLoaded",
  "expectSalesFiguresLoaded",
];

describe("journey-helpers.ts readiness helpers wait web-first and fail when the screen never loads", () => {
  for (const name of HELPERS) {
    it(`${name} asserts with expect(...), catches nothing and does not sleep`, () => {
      const body = helper(name);
      expect(body).toMatch(/await expect\(/);
      expect(body, `${name} must fail, not pass, when the screen never loads`).not.toMatch(/\.catch\(/);
      expect(body, `${name}: no early return, condition, try or catch can skip or swallow a wait`).not.toMatch(SKIP_OR_SWALLOW);
      expect(body, `${name}: no short-circuit or ternary can skip a wait`).not.toMatch(SHORT_CIRCUIT);
      expect(body, `${name}: every expect is awaited`).not.toMatch(UNAWAITED_EXPECT);
      expect(body.slice(body.indexOf("{")), `${name}: no nested function (fired un-awaited, its waits would float)`).not.toMatch(NESTED_FUNCTION);
      expect(danglingExpects(body), `${name}: every expect calls a matcher`).toEqual([]);
      expect(body).not.toMatch(/waitForTimeout|setTimeout|toPass\(|expect\.soft/);
      expect(body, `${name} keeps the configured expect timeout`).not.toMatch(/timeout\s*:/);
    });
  }

  it("expectTodayLoaded waits for the Needs you block, Today's read, the command queue, Due this week and the KEY switch read, and rejects their error notices", () => {
    const body = helper("expectTodayLoaded");
    expect(body).toMatch(/const needsYou = main\.getByRole\("region",\s*\{\s*name:\s*\/\^needs you\$\/i\s*\}\);/);
    const drawn = waitAt(body, /^needsYou\s*,/, ".toBeVisible()");
    const answered = waitAt(body, /^needsYou\.getByText\("Loading…",\s*\{\s*exact:\s*true\s*\}\)/, ".toHaveCount(0)");
    const unavailable = waitAt(body, /^main\.getByTestId\("today-unavailable"\)/, ".toHaveCount(0)");
    expect(drawn, "the Needs you block is drawn").toBeGreaterThanOrEqual(0);
    expect(answered, "Today's read has answered, once Needs you is drawn").toBeGreaterThan(drawn);
    expect(unavailable, "a failed GET .../today is rejected once the read has answered").toBeGreaterThan(answered);
    const checking = waitAt(body, /^main\.getByText\("Checking what is due…"/, ".toHaveCount(0)");
    expect(checking, "Due this week has answered, once Today is drawn").toBeGreaterThan(drawn);
    expect(waitAt(body, /^main\.getByText\(\/\^Could not load what is due\/\)/, ".toHaveCount(0)"), "the Due error is rejected once Due has answered").toBeGreaterThan(checking);
    const refresh = waitAt(body, /^needsYou\.getByRole\("button",\s*\{\s*name:\s*"Refresh",\s*exact:\s*true,\s*disabled:\s*false\s*\}\)/, ".toBeVisible()");
    expect(refresh, "the queue's Refresh is disabled while its read is out").toBeGreaterThanOrEqual(0);
    const queueErrors = allWaitsAt(body, /^main\.getByTestId\("command-queue-unavailable"\)/, ".toHaveCount(0)");
    expect(queueErrors, "every command-queue-unavailable wait is awaited with .toHaveCount(0) (N19)").toHaveLength(2);
    expect(queueErrors[0], "a queue error is named before the Refresh wait (on an error Refresh is replaced by Retry)").toBeLessThan(refresh);
    expect(queueErrors[1], "and checked again after the Refresh wait").toBeGreaterThan(refresh);
            expect(waitAt(body, /^main\.locator\('\[data-key-read="settled"\]'\)/, ".toBeAttached()")).toBeGreaterThanOrEqual(0);
  });

  it("expectStorePageLoaded waits for the page's h1, then rejects the error boundary, not-found and offline h1s", () => {
    const body = helper("expectStorePageLoaded");
    const drawn = waitAt(body, /^shop\.getByRole\("heading",\s*\{\s*level:\s*1\s*\}\)\.first\(\)/, ".toBeVisible()");
    const notError = waitAt(body, /^\s*shop\.getByRole\("heading",\s*\{\s*level:\s*1,\s*name:\s*STORE_PAGE_NOT_LOADED\s*\}\)/, ".toHaveCount(0)");
    expect(drawn).toBeGreaterThanOrEqual(0);
    expect(notError, "an absence alone passes on the loading screen").toBeGreaterThan(drawn);
    const constant = code("journey-helpers.ts").match(/export const STORE_PAGE_NOT_LOADED = \/(.*)\/i;/);
    expect(constant, "STORE_PAGE_NOT_LOADED is a case-insensitive regex literal").not.toBeNull();
    const re = new RegExp(constant![1], "i");
    for (const notice of ["Something went wrong", "Page Not Found", "This store is temporarily unavailable"]) expect(re.test(notice), notice).toBe(true);
  });

  it("expectMoneyOverviewLoaded waits for the Cash Balance tile and rejects the failed-read banner", () => {
    const body = helper("expectMoneyOverviewLoaded");
    const tile = waitAt(body, /^main\.getByText\(\/\^cash balance\$\/i\)\.first\(\)/, ".toBeVisible()");
    const banner = waitAt(body, /^main\.getByText\(\/\^Some data failed to load:\/\)/, ".toHaveCount(0)");
    expect(tile).toBeGreaterThanOrEqual(0);
    expect(banner, "the banner is checked once the tile is drawn").toBeGreaterThan(tile);
  });

  it("expectMoneyInLoaded waits for the page (its tab) before it waits for 'Loading payments…' and 'Reading payment claims…' to go", () => {
    const body = helper("expectMoneyInLoaded");
    const drawn = waitAt(body, /^main\.getByRole\("tab",\s*\{\s*name:\s*\/\^recent activity\/i\s*\}\)/, ".toBeVisible()");
    const answered = waitAt(body, /^main\.getByText\("Loading payments…"/, ".toHaveCount(0)");
    const claims = waitAt(body, /^main\.getByText\("Reading payment claims…"/, ".toHaveCount(0)");
    expect(drawn).toBeGreaterThanOrEqual(0);
    expect(answered, "an absence alone passes before the page is drawn").toBeGreaterThan(drawn);
    expect(claims, "the claims read is waited for, after the page is drawn").toBeGreaterThan(drawn);
  });

  it("expectYourPageLoaded waits for Your page's own doors (tabs or buttons named Share, Launch, Design or Preview) inside main", () => {
    const body = helper("expectYourPageLoaded");
    expect(body).toMatch(/const main = page\.getByRole\("main"\);/);
    expect(body).toContain("const doors = /^(share|launch|design)|preview/i;");
    expect(waitAt(body, /^\s*main\.getByRole\("tab",\s*\{\s*name:\s*doors\s*\}\)\.or\(main\.getByRole\("button",\s*\{\s*name:\s*doors\s*\}\)\)/, ".toBeVisible()")).toBeGreaterThanOrEqual(0);
  });

  it("expectQuotesTabLoaded waits for the Quotes toolbar's Search quotes box, then for no exact 'Loading' status in main", () => {
    const body = helper("expectQuotesTabLoaded");
    expect(body).toMatch(/const main = page\.locator\("main"\)\.first\(\);/);
    const drawn = waitAt(body, /^main\.getByRole\("textbox",\s*\{\s*name:\s*"Search quotes",\s*exact:\s*true\s*\}\)/, ".toBeVisible()");
    const skeleton = waitAt(body, /^main\.getByRole\("status",\s*\{\s*name:\s*"Loading",\s*exact:\s*true\s*\}\)/, ".toHaveCount(0)");
    expect(drawn, "the toolbar is drawn").toBeGreaterThanOrEqual(0);
    expect(skeleton, "an absence alone passes before the page is drawn").toBeGreaterThan(drawn);
  });

  it("expectSalesFiguresLoaded waits for the KPI strip, then for its data-state to say loaded, then for no exact 'Loading' status in main (FU-S3-03)", () => {
    const body = helper("expectSalesFiguresLoaded");
    expect(body).toMatch(/const main = page\.locator\("main"\)\.first\(\);/);
    expect(body).toMatch(/const strip = main\.getByTestId\("commerce-kpi-strip"\);/);
    const drawn = waitAt(body, /^strip\s*,/, ".toBeVisible()");
    // The one marker that is the server's answer: loading, refreshing, failed and no-access are rejected (the strip
    // draws no figure in them), and the failure names the state shown (Playwright prints the received attribute).
    const loaded = waitAt(body, /^strip\s*,/, '.toHaveAttribute("data-state", "loaded")');
    const skeleton = waitAt(body, /^main\.getByRole\("status",\s*\{\s*name:\s*"Loading",\s*exact:\s*true\s*\}\)/, ".toHaveCount(0)");
    expect(drawn, "the strip is drawn").toBeGreaterThanOrEqual(0);
    expect(loaded, "the strip says loaded, once drawn").toBeGreaterThan(drawn);
    expect(skeleton, "no tab skeleton is left, once the strip is drawn").toBeGreaterThan(drawn);
    // A poll over the strip's text would accept a placeholder figure (D7's old poll accepted "TTD 0"): the marker only.
    expect(body).not.toMatch(/expect\s*\.poll|innerText|textContent/);
  });

  it("settle() is unchanged: networkidle plus its fixed wait, the readiness lives in the steps", () => {
    const body = helper("settle");
    expect(body).toMatch(/waitForLoadState\("networkidle"/);
    expect(body).toMatch(/waitForTimeout\(ms\)/);
  });
});

// ── each AT-RISK step waits for its screen before it reads ──

/** An inline wait a step must await, anchored to its own expect call: its subject and its exact matcher. */
type Wait = [subject: RegExp, matcher: string];

const STEPS: Array<{ id: string; file: string; read: string; wait: RegExp; waits?: Wait[] }> = [
  { id: "A8 day one (absences on Today)", file: "a-start-business.spec.ts", read: 'await test.step("no percentage"', wait: /await expectTodayLoaded\(page\)/ },
  { id: "B4/B5 listings on /book (counts, 0 asserted)", file: "b-catalog.spec.ts", read: "product: await shop.getByText(product.name, { exact: true }).count()", wait: /await expectStorePageLoaded\(shop\)/ },
  {
    id: "C6 raw labels on each customer tab (absences)",
    file: "c-customer.spec.ts",
    read: "const text = await page.locator(\"body\").innerText();\n      for (const m of text.match(/\\b[A-Z][a-z]+\\.[A-Z][a-z]+\\b/g)",
    wait: /await expect\(page\.getByRole\("heading", \{ level: 1, name: `Jade \$\{last\}` \}\)[^;]*toBeVisible\(\);\s*await expect\(page\.locator\("main"\)\.first\(\)\.getByText\(\/\^Loading\\b[^;]*toHaveCount\(0\);\s*await expect\(page\.locator\("main"\)\.first\(\)\.getByRole\("alert"\)[^;]*toHaveCount\(0\)/,
    waits: [
      [/^page\.getByRole\("heading", \{ level: 1, name: `Jade \$\{last\}` \}\),/, ".toBeVisible()"],
      [/^page\.locator\("main"\)\.first\(\)\.getByText\(\/\^Loading\\b\.\*\(\\\.\\\.\\\.\|…\)\$\/\)/, ".toHaveCount(0)"],
      [/^page\.locator\("main"\)\.first\(\)\.getByRole\("alert"\)/, ".toHaveCount(0)"],
    ],
  },
  { id: "C7 trash's Contacts filter (branch)", file: "c-customer.spec.ts", read: "if (await contacts.count()) await contacts.first().click();", wait: /await expect\(contacts\.or\(row\)\.first\(\)[\s\S]*?\.toBeVisible\(\)/, waits: [[/^contacts\.or\(row\)\.first\(\)/, ".toBeVisible()"]] },
  { id: "B3 and D1 openNewQuoteSheet (branch on the panel's New Quote)", file: "journey-helpers.ts", read: "(await panelNewQuote.count()) > 0", wait: /await expectQuotesTabLoaded\(page\)/ },
  { id: "D rowOf (branch on a structural row)", file: "d-quote-deposit.spec.ts", read: "if (await structural.count()) return structural.last();", wait: /await expect\(page\.getByText\(text\)[\s\S]*?\.toBeVisible\(\)/, waits: [[/^page\.getByText\(text\)/, ".toBeVisible()"]] },
  { id: "F1 Your page shares /book/<slug> (branch, and an absence)", file: "f-bookings.spec.ts", read: "if (await share.count()) {", wait: /await expectYourPageLoaded\(page\)/ },
  { id: "G1 the store's cards (counted)", file: "g-sell-online.spec.ts", read: "const cards = await cardTexts(shop, product.name);", wait: /await expectStorePageLoaded\(shop\)/ },
  { id: "G10 no unearned badge (absence)", file: "g-sell-online.spec.ts", read: 'const unearned = ["Verified Business"', wait: /await expectStorePageLoaded\(shop\)/ },
  { id: "H3 Money in's text and tabs", file: "h-money.spec.ts", read: "let text = await mainText(page);", wait: /await expectMoneyInLoaded\(page\);[\s\S]*?await expect\(page\.locator\("main"\)\.first\(\)\.getByTestId\("recorded-payment-row"\)\.first\(\)[^;]*\.toBeVisible\(\)/, waits: [[/^page\.locator\("main"\)\.first\(\)\.getByTestId\("recorded-payment-row"\)\.first\(\)/, ".toBeVisible()"]] },
  { id: "I openToday (I1 count, I5 and I6 absences)", file: "i-today.spec.ts", read: "const blockHeading = main.getByRole(\"heading\")", wait: /await expectTodayLoaded\(page\)/ },
  { id: "I4 Money > Overview's figures", file: "i-today.spec.ts", read: "const overviewText =", wait: /await expectMoneyOverviewLoaded\(page\)/ },
  { id: "J4 the Team screen's Members tab (branch)", file: "j-team.spec.ts", read: "if (await membersTab.count()) await membersTab.first().click();", wait: /await expect\(membersTab\.or\(row\)\.first\(\)[\s\S]*?\.toBeVisible\(\)/, waits: [[/^membersTab\.or\(row\)\.first\(\)/, ".toBeVisible()"]] },
  { id: "J9 My account (an absence)", file: "j-team.spec.ts", read: '"it is not the business\'s profile"', wait: /await expect\(page\.locator\("main"\)\.first\(\)\.getByText\(staff\.email\)[\s\S]*?\.toBeVisible\(\)/, waits: [[/^page\.locator\("main"\)\.first\(\)\.getByText\(staff\.email\)/, ".toBeVisible()"]] },
  { id: "K openToday (doors counted, absences)", file: "k-key.spec.ts", read: "async function todayDrawerClosed", wait: /await expectTodayLoaded\(page\)/ },
  { id: "K1 Today under KEY_DISABLED (absence)", file: "k-key.spec.ts", read: "const findings = await keyUiFindings(page);\n        const paste", wait: /if \(path === "\/app\/command-center"\) await expectTodayLoaded\(page\)/ },
  { id: "smoke: no KEY UI on Today (absence)", file: "smoke.spec.ts", read: "const findings = await keyUiFindings(page);", wait: /await expectTodayLoaded\(page\)/ },
  { id: "L5 Money in lists the sale", file: "l-quick-sale.spec.ts", read: '"the 22.00 cash payment in Money in"', wait: /await expectMoneyInLoaded\(page\);[\s\S]*?await expect\(page\.locator\("main"\)\.first\(\)\.getByTestId\("recorded-payment-row"\)\.first\(\)[^;]*\.toBeVisible\(\)/, waits: [[/^page\.locator\("main"\)\.first\(\)\.getByTestId\("recorded-payment-row"\)\.first\(\)/, ".toBeVisible()"]] },
  { id: "L pickItem's search box (branch)", file: "l-quick-sale.spec.ts", read: "if (await search.count()) await search.first().fill(item.name);", wait: /await expect\(search\.or\(row\)\.first\(\)[\s\S]*?\.toBeVisible\(\)/, waits: [[/^search\.or\(row\)\.first\(\)/, ".toBeVisible()"]] },
];

describe("each AT-RISK step waits, web-first, for its screen between its navigation and its read", () => {
  for (const { id, file, read, wait, waits } of STEPS) {
    it(id, () => {
      const between = beforeRead(file, read);
      expect(between, `${file}: ${id} waits for its screen before it reads`).toMatch(wait);
      for (const [subject, matcher] of waits ?? []) {
        expect(waitAt(between, subject, matcher), `${file}: ${id} awaits ${matcher} on ${subject}`).toBeGreaterThanOrEqual(0);
      }
      expect(between, `${file}: ${id}: nothing between the navigation and the read is caught`).not.toMatch(SWALLOW);
      expect(between, `${file}: ${id}: no un-awaited wrapper (test.step, async IIFE, void) around the wait`).not.toMatch(FLOATING_WRAPPER);
      expect(between, `${file}: ${id}: every expect between the navigation and the read is awaited`).not.toMatch(UNAWAITED_EXPECT);
      // Cut at the last ";": the slice ends mid-statement at the read (J9's and L5's `expect.soft(text, `).
      expect(danglingExpects(between.slice(0, between.lastIndexOf(";") + 1)), `${file}: ${id}: every expect calls a matcher`).toEqual([]);
    });
  }

  it("H10 reads each Money screen once it has loaded: Overview, Expenses & bills, the expense's page, Reports", () => {
    const src = code("h-money.spec.ts");
    const start = src.indexOf('test("H10 ');
    expect(start).toBeGreaterThanOrEqual(0);
    const h10 = src.slice(start);
    expect(danglingExpects(h10), "H10: every expect calls a matcher").toEqual([]);
    expect(h10).toMatch(/openMoney\(page, "Overview"\);\s*await expectMoneyOverviewLoaded\(page\);/);
    expect(h10).toMatch(/openMoney\(page, "Expenses & bills"\);\s*await expect\([^;]*getByText\(description\)[^;]*\.toBeVisible\(\);/);
    expect(h10).toMatch(/goto\(`\/app\/expenses\/\$\{expense\.id\}`\);\s*await settle\(page, 1_500\);\s*await expect\([^;]*getByRole\("heading", \{ level: 1, name: "Massy Stores" \}\)[^;]*\.toBeVisible\(\);/);
    expect(h10).toMatch(/openMoney\(page, "Reports"\);\s*await expectReportsLoaded\(page\);/);
    const reports = src.slice(src.indexOf("async function expectReportsLoaded("));
    const body = reports.slice(0, reports.indexOf("\n}\n"));
    expect(body).toMatch(/getByRole\("tab"\)[\s\S]*?toBeVisible\(\)[\s\S]*?Generating your[\s\S]*?toHaveCount\(0\)/);
    expect(body).not.toMatch(/\.catch\(|waitForTimeout/);
    expect(body).not.toMatch(SKIP_OR_SWALLOW);
    expect(body).not.toMatch(SHORT_CIRCUIT);
    expect(body).not.toMatch(UNAWAITED_EXPECT);
    expect(body.slice(body.indexOf("{"))).not.toMatch(NESTED_FUNCTION);
    expect(danglingExpects(body), "expectReportsLoaded: every expect calls a matcher").toEqual([]);
  });
});

// ── the markers the helpers wait on still exist in the app ──

/**
 * The guard above compares each helper's markers with its own copies. An app rename would make an absence check
 * (`toHaveCount(0)` on a text the app no longer draws) pass vacuously and a presence check fail, so each marker is
 * also looked up in the app source that draws it. Only the marker strings are pinned, not the code around them.
 */
const APP_MARKERS: Array<{ helper: string; file: string; marker: string }> = [
  { helper: "expectTodayLoaded", file: "app/app/command-center/today/today-blocks.tsx", marker: '<Block title="Needs you"' },
  { helper: "expectTodayLoaded", file: "app/app/command-center/today/today-blocks.tsx", marker: "Loading…" },
  { helper: "expectTodayLoaded", file: "app/app/command-center/today/today-blocks.tsx", marker: 'data-testid="today-unavailable"' },
  { helper: "expectTodayLoaded", file: "app/app/command-center/page.tsx", marker: 'data-testid="command-queue-unavailable"' },
  { helper: "expectTodayLoaded", file: "app/app/command-center/page.tsx", marker: "data-key-read={keyReadSettled ? \"settled\"" },
  { helper: "expectTodayLoaded", file: "components/command/command-queue-v2.tsx", marker: "Refresh" },
  { helper: "expectTodayLoaded", file: "components/command/command-queue-v2.tsx", marker: "disabled={loading}" },
  { helper: "expectTodayLoaded", file: "app/app/command-center/components/due-obligations-panel.tsx", marker: "Checking what is due…" },
  { helper: "expectTodayLoaded", file: "app/app/command-center/components/due-obligations-panel.tsx", marker: "Could not load what is due" },
  { helper: "expectStorePageLoaded", file: "app/book/[slug]/error.tsx", marker: "Something went wrong" },
  { helper: "expectStorePageLoaded", file: "app/book/[slug]/page.tsx", marker: "This store is temporarily unavailable</h1>" },
  { helper: "expectStorePageLoaded", file: "app/book/[slug]/page.tsx", marker: "Page Not Found</h1>" },
  { helper: "expectMoneyOverviewLoaded", file: "app/app/financial-flow/page.tsx", marker: 'label="Cash Balance"' },
  { helper: "expectMoneyOverviewLoaded", file: "app/app/financial-flow/page.tsx", marker: "Some data failed to load:" },
  { helper: "expectMoneyInLoaded", file: "app/app/payments/page.tsx", marker: 'label: "Recent activity"' },
  { helper: "expectMoneyInLoaded", file: "app/app/payments/page.tsx", marker: "Loading payments…" },
  { helper: "expectMoneyInLoaded", file: "app/app/payments/page.tsx", marker: "Reading payment claims…" },
  { helper: "H3 and L5", file: "app/app/payments/page.tsx", marker: 'data-testid="recorded-payment-row"' },
  { helper: "expectQuotesTabLoaded", file: "app/app/commerce/quotes/quotes-panel.tsx", marker: 'aria-label="Search quotes"' },
  { helper: "expectQuotesTabLoaded", file: "app/app/commerce/components/tab-frame.tsx", marker: 'role="status" aria-label="Loading"' },
  { helper: "expectSalesFiguresLoaded", file: "app/app/commerce/components/commerce-kpi-strip.tsx", marker: 'data-testid="commerce-kpi-strip" data-state={state}' },
  { helper: "expectSalesFiguresLoaded", file: "app/app/commerce/components/commerce-kpi-strip.tsx", marker: 'state = refreshing ? "refreshing" : "loaded";' },
  { helper: "expectSalesFiguresLoaded", file: "app/app/commerce/components/commerce-kpi-strip.tsx", marker: 'data-testid="commerce-kpi-strip" data-state="no-access"' },
  { helper: "expectSalesFiguresLoaded", file: "app/app/commerce/components/tab-frame.tsx", marker: 'role="status" aria-label="Loading"' },
  { helper: "the deposit sweep's hero", file: "app/app/commerce/components/commerce-overview-tab.tsx", marker: 'data-testid="sales-revenue-hero"' },
  { helper: "the deposit sweep's hero", file: "app/app/commerce/components/commerce-overview-tab.tsx", marker: "{formatCurrencyCompact(collected, currency)} collected" },
  { helper: "the deposit sweep's chip", file: "app/app/commerce/components/commerce-header-right.tsx", marker: 'data-testid="commerce-revenue-pulse"' },
  { helper: "the deposit sweep's chip", file: "app/app/commerce/components/commerce-header-right.tsx", marker: '" received this month"' },
];

describe("each readiness marker is still drawn by the app (an app rename cannot make a check vacuous)", () => {
  for (const { helper: name, file, marker } of APP_MARKERS) {
    it(`${name}: ${file} draws ${JSON.stringify(marker)}`, () => {
      const src = fs.readFileSync(path.join(APP, file), "utf8");
      expect(src.includes(marker), `${file} no longer has ${JSON.stringify(marker)}: update ${name} and this list together`).toBe(true);
    });
  }
});

// ── a fallback door to the New Quote sheet is the page's own, never the app shell's (FU-QES-JOURNEY-D1-PHONE-RACE) ──

const CONTAINER_LOCATOR_METHODS = new Set([
  "locator",
  "getByRole",
  "getByTestId",
  "getByLabel",
  "getByPlaceholder",
  "getByText",
  "getByTitle",
  "getByAltText",
  "frameLocator",
]);

const LOCATOR_CHAIN_METHODS = new Set(["first", "last", "nth", "filter", "and", "or"]);
const WHOLE_DOCUMENT_SELECTORS = new Set(["html", "body", ":root", "*"]);

function unwrapExpr(expr: ts.Expression): ts.Expression {
  let cur = expr;
  while (
    ts.isParenthesizedExpression(cur) ||
    ts.isAsExpression(cur) ||
    ts.isSatisfiesExpression(cur) ||
    ts.isNonNullExpression(cur) ||
    ts.isAwaitExpression(cur)
  ) {
    cur = cur.expression;
  }
  return cur;
}

function readStaticString(expr: ts.Expression | undefined): string | null {
  if (!expr) return null;
  const u = unwrapExpr(expr);
  if (ts.isStringLiteral(u) || ts.isNoSubstitutionTemplateLiteral(u)) return u.text;
  return null;
}

function readAccessName(callee: ts.Expression): { receiver: ts.Expression; method: string } | null {
  const u = unwrapExpr(callee);
  if (ts.isPropertyAccessExpression(u)) {
    return { receiver: u.expression, method: u.name.text };
  }
  if (ts.isElementAccessExpression(u)) {
    const method = readStaticString(u.argumentExpression);
    if (method) return { receiver: u.expression, method };
  }
  return null;
}

function isExactNewRegex(pattern: string, flags: string): boolean {
  const normalized = pattern.trim();
  if (normalized === "^New$") return true;
  if (normalized.toLowerCase() === "^new$" && flags.includes("i")) return true;
  return false;
}

function isExactNewOptions(arg: ts.Expression | undefined): boolean {
  if (!arg) return false;
  const u = unwrapExpr(arg);
  if (!ts.isObjectLiteralExpression(u)) return false;
  let nameStr: string | null = null;
  let exactTrue = false;
  let exactRegex = false;
  for (const prop of u.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = ts.isIdentifier(prop.name)
      ? prop.name.text
      : ts.isStringLiteral(prop.name)
        ? prop.name.text
        : null;
    if (key === "name") {
      const s = readStaticString(prop.initializer);
      if (s !== null) {
        nameStr = s;
      } else {
        const init = unwrapExpr(prop.initializer);
        if (ts.isRegularExpressionLiteral(init)) {
          const text = init.text;
          const lastSlash = text.lastIndexOf("/");
          if (lastSlash > 0 && isExactNewRegex(text.slice(1, lastSlash), text.slice(lastSlash + 1))) {
            exactRegex = true;
          }
        } else if (
          (ts.isNewExpression(init) || ts.isCallExpression(init)) &&
          ts.isIdentifier(init.expression) &&
          init.expression.text === "RegExp"
        ) {
          const pat = readStaticString(init.arguments?.[0]);
          const flags = readStaticString(init.arguments?.[1]) ?? "";
          if (pat !== null && isExactNewRegex(pat, flags)) exactRegex = true;
        }
      }
    } else if (key === "exact") {
      const init = unwrapExpr(prop.initializer);
      if (init.kind === ts.SyntaxKind.TrueKeyword) exactTrue = true;
    }
  }
  return exactRegex || (nameStr === "New" && exactTrue);
}

/**
 * Resolves whether `expr` is proven to be a scoped container Locator (not a whole `Page` held under any name).
 * Fail-closed (FU-QES-D1-GUARD-NAME-BLIND-SPOTS): an unknown identifier, a `Page` parameter, a `newPage()` / `.page()`
 * expression, or a whole-document selector (`html`, `body`, `:root`) is rejected regardless of variable name.
 */
function isProvenScopedContainer(
  expr: ts.Expression,
  startNode: ts.Node,
  seen: Set<ts.Node> = new Set(),
): boolean {
  const u = unwrapExpr(expr);
  if (ts.isCallExpression(u)) {
    const access = readAccessName(u.expression);
    if (!access) return false;
    if (CONTAINER_LOCATOR_METHODS.has(access.method)) {
      if (access.method === "locator") {
        const selector = readStaticString(u.arguments[0]);
        if (selector !== null && WHOLE_DOCUMENT_SELECTORS.has(selector.trim().toLowerCase())) {
          return false;
        }
      }
      return true;
    }
    if (LOCATOR_CHAIN_METHODS.has(access.method)) {
      return isProvenScopedContainer(access.receiver, startNode, seen);
    }
    return false;
  }

  if (ts.isIdentifier(u)) {
    const targetName = u.text;
    let scope: ts.Node | undefined = startNode;
    while (scope) {
      if (ts.isFunctionLike(scope)) {
        for (const param of scope.parameters) {
          if (ts.isIdentifier(param.name) && param.name.text === targetName) {
            if (param.type && ts.isTypeReferenceNode(param.type) && ts.isIdentifier(param.type.typeName)) {
              return param.type.typeName.text === "Locator";
            }
            return false;
          }
        }
      }
      if (ts.isBlock(scope) || ts.isSourceFile(scope) || ts.isModuleBlock(scope)) {
        const statements = scope.statements;
        for (const stmt of statements) {
          if (!ts.isVariableStatement(stmt)) continue;
          const isConst = (stmt.declarationList.flags & ts.NodeFlags.Const) !== 0;
          for (const decl of stmt.declarationList.declarations) {
            if (!ts.isIdentifier(decl.name) || decl.name.text !== targetName) continue;
            if (!isConst || !decl.initializer || seen.has(decl)) return false;
            seen.add(decl);
            return isProvenScopedContainer(decl.initializer, decl, seen);
          }
        }
      }
      scope = scope.parent;
    }
    return false;
  }

  return false;
}

/**
 * Every `getByRole("button", { ... })` in `src` whose name is exactly "New" (`name: "New"` with `exact: true`, or
 * `/^new$/i` / `new RegExp("^new$", "i")`), with its receiver text and whether that receiver is proven to be a scoped
 * container locator. The app shell's New is the header button (never named exactly "New") and, on the phone, the bottom
 * bar's (exactly "New", outside main), so a page-wide exact "New" presses a different control per project and per load
 * phase: on the phone, while the page is loading, the bottom bar's, whose menu has no New quote and whose click-catcher
 * covers the page (RND-QES-JOURNEY-D1-PHONE-RACE).
 */
function exactNewButtons(src: string): Array<{ receiver: string; call: string; isScopedContainer: boolean }> {
  const sf = ts.createSourceFile("journey.ts", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: Array<{ receiver: string; call: string; isScopedContainer: boolean }> = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const access = readAccessName(node.expression);
      if (access && access.method === "getByRole") {
        const role = readStaticString(node.arguments[0]);
        if (role === "button" && isExactNewOptions(node.arguments[1])) {
          found.push({
            receiver: access.receiver.getText(sf),
            call: node.getText(sf),
            isScopedContainer: isProvenScopedContainer(access.receiver, node),
          });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("a button named exactly New is looked up in a container, never page-wide", () => {
  const files = fs.readdirSync(JOURNEYS).filter((f) => f.endsWith(".ts"));

  it("the rule sees exact New calls and fails closed on any receiver not proven to be a container locator (FU-QES-D1-GUARD-NAME-BLIND-SPOTS)", () => {
    const calls = exactNewButtons(code("journey-helpers.ts"));
    expect(calls.map((c) => ({ receiver: c.receiver, isScopedContainer: c.isScopedContainer }))).toEqual([
      { receiver: "main", isScopedContainer: true },
    ]);

    // Standard page-wide calls (original names)
    expect(exactNewButtons('page.getByRole("button", { name: "New", exact: true })')).toMatchObject([
      { receiver: "page", isScopedContainer: false },
    ]);
    expect(exactNewButtons("page.getByRole('button', { exact: true, name: 'New' })")).toMatchObject([
      { receiver: "page", isScopedContainer: false },
    ]);
    expect(exactNewButtons('scope.page().getByRole("button", { name: /^new$/i })')).toMatchObject([
      { receiver: "scope.page()", isScopedContainer: false },
    ]);
    expect(exactNewButtons('page.getByRole("button", { name: /^new\\b/i })')).toEqual([]);

    // FU-QES-D1-GUARD-NAME-BLIND-SPOTS: renamed pages, inline newPage(), bracket/template/RegExp, and document roots
    for (const bad of [
      'const tab = await ctx.newPage(); tab.getByRole("button", { name: "New", exact: true });',
      'function run(ownerView: Page) { ownerView.getByRole("button", { name: "New", exact: true }); }',
      'async function run() { (await browser.newPage()).getByRole("button", { name: "New", exact: true }); }',
      'memberTab["getByRole"](`button`, { name: `New`, exact: true });',
      'memberTab?.getByRole("button", { name: new RegExp("^new$", "i") });',
      'const doc = page.locator("body"); doc.getByRole("button", { name: "New", exact: true });',
      'page.locator("html").getByRole("button", { name: "New", exact: true });',
      'let x = page.locator("main"); x = otherPage; x.getByRole("button", { name: "New", exact: true });',
    ]) {
      const hits = exactNewButtons(bad);
      expect(hits, `expected hit for: ${bad}`).toHaveLength(1);
      expect(hits[0].isScopedContainer, `expected fail-closed rejection for: ${bad}`).toBe(false);
    }

    // Proven scoped containers are accepted regardless of variable name
    for (const good of [
      'const main = page.locator("main"); main.getByRole("button", { name: "New", exact: true });',
      'const panel = page.locator("main").first(); panel.getByRole("button", { name: "New", exact: true });',
      'page.getByRole("dialog").getByRole("button", { name: "New", exact: true });',
      'function run(sheet: Locator) { sheet.getByRole("button", { name: "New", exact: true }); }',
    ]) {
      const hits = exactNewButtons(good);
      expect(hits, `expected hit for: ${good}`).toHaveLength(1);
      expect(hits[0].isScopedContainer, `expected scoped container allow for: ${good}`).toBe(true);
    }
  });

  for (const file of files) {
    it(`${file}: no page-wide button named exactly New`, () => {
      const uncontained = exactNewButtons(code(file)).filter((c) => !c.isScopedContainer);
      expect(uncontained.map((c) => c.call), `${file}: look the page's own New up in a proven container locator (main, its header, dialog)`).toEqual([]);
    });
  }

  it("openNewQuoteSheet's fallback asserts one Sales New in main before it presses it, and both doors go through press()", () => {
    const body = helper("openNewQuoteSheet");
    expect(body).toMatch(/const salesNew = main\.getByRole\("button", \{ name: "New", exact: true \}\);/);
    const one = waitAt(body, /^salesNew\s*,/, ".toHaveCount(1)");
    expect(one, "the Sales New is unique in main").toBeGreaterThanOrEqual(0);
    expect(body.indexOf("await press(salesNew,"), "it is pressed once found unique").toBeGreaterThan(one);
    expect(body).toMatch(/await press\(panelNewQuote\.first\(\),/);
    expect(body).toMatch(/await press\(main\.getByRole\("button", \{ name: \/\^new quote\\b\/i \}\)/);
    expect(body).toMatch(/test\.info\(\)\.annotations\.push\(\{ type: "new-quote-door", description: door \}\)/);
    expect(body).not.toMatch(SWALLOW);
    expect(body).not.toMatch(UNAWAITED_EXPECT);
    expect(body).not.toMatch(/\.click\(|waitForTimeout|menuitem/);
  });

  it("D1 (KEY on and off) opens New quote from the panel's own door; B3 uses the same opener", () => {
    const d = code("d-quote-deposit.spec.ts");
    const doors = [...d.matchAll(/await openNewQuoteSheet\(page\);\s*expect\(door, [^)]*\)\.toBe\("panel"\);/g)];
    expect(doors, "both D1 tests assert the panel door").toHaveLength(2);
    expect(d).not.toMatch(/async function openNewQuote\b/);
    const b = code("b-catalog.spec.ts");
    expect(b).toMatch(/await openNewQuoteSheet\(page\);/);
    expect(b).not.toMatch(/async function openNewQuote\b/);
  });
});

// ── Sales figures are read once the strip says loaded, never off a placeholder (FU-S3-03, RND-SALES-KPI-STRIP-TRUTH) ──

/** The source of one test, from its title to the next `test(` (comments removed). */
function testSource(file: string, title: string): string {
  const src = code(file);
  const start = src.indexOf(`test("${title}`);
  expect(start, `${file} has the test "${title}"`).toBeGreaterThanOrEqual(0);
  const next = src.indexOf("\n  test(", start + 1);
  return next < 0 ? src.slice(start) : src.slice(start, next);
}

/**
 * A branch in the sweep's Sales step: an `if (`, a ternary (spaced or not), `??`, `&&` or `||`. Not a regex group's
 * `(?!`, `(?<!`, `(?:` (the `?` follows a `(`) nor optional chaining `?.`; so the step's own regexes do not match.
 */
const SWEEP_BRANCH = /\bif\s*\(|(?<!\()\?(?![.!=<:])|&&|\|\|/;

describe("D7, the deposit sweep and J6 read Sales once its figures have loaded (FU-S3-03)", () => {
  it("the sweep's branch pin catches an if, a ternary spaced or not, ?? and short-circuits, and not a regex group or ?.", () => {
    for (const branch of ["if (shown) check();", "const t = shown ? a : b;", "const t = shown?a:b;", "shown?await hero.innerText():\"\"", "const t = a ?? b;", "const t = a??b;", "shown && check()", "a || b"]) {
      expect(SWEEP_BRANCH.test(branch), branch).toBe(true);
    }
    for (const fine of ["/TTD 400(?![.,\\d])/i", "/(?<!\\d)0%/", "/(?:a|b)/", "x?.y", "x!.y"]) expect(SWEEP_BRANCH.test(fine), fine).toBe(false);
  });

  it("D7 waits for each screen's own loaded state (Sales' strip, Today, Money > Overview) and reads Sales off the strip alone; no poll, no catch", () => {
    const d7 = testSource("d-quote-deposit.spec.ts", "D7 ");
    // The old wait polled for "a figure after Owed", which the placeholder "TTD 0" is, and swallowed its timeout.
    expect(d7, "D7: no poll over the screen's text (it accepted the placeholder)").not.toMatch(/expect\s*\.poll/);
    expect(d7, "D7: nothing caught").not.toMatch(SWALLOW);
    expect(d7, "D7: every expect but the soft figure checks is awaited").not.toMatch(UNAWAITED_EXPECT);
    expect(d7).toMatch(/where: "Sales", path: "\/app\/commerce", ready: expectSalesFiguresLoaded, scope: \(page: Page\) => page\.locator\("main"\)\.first\(\)\.getByTestId\("commerce-kpi-strip"\)/);
    expect(d7).toMatch(/where: "Today \(Pulse\)", path: "\/app\/command-center", ready: expectTodayLoaded,/);
    expect(d7).toMatch(/where: "Money > Overview", path: "\/app\/financial-flow", ready: expectMoneyOverviewLoaded,/);
    const between = beforeRead("d-quote-deposit.spec.ts", "const text = fold(await scope(page).innerText());");
    expect(between, "D7 waits for the screen's loaded state between its navigation and its read").toMatch(/await ready\(page\);/);
    expect(between).not.toMatch(SWALLOW);
    expect(between).not.toMatch(FLOATING_WRAPPER);
    expect(between).not.toMatch(UNAWAITED_EXPECT);
  });

  it("the deposit sweep's Sales step waits for the strip, with no fixed delay, and reads the strip and the hero by element, the hero unconditionally", () => {
    const src = code("../sweep-deposit-totals.spec.ts");
    const start = src.indexOf('await test.step("Sales:');
    expect(start, "the sweep has its Sales step").toBeGreaterThanOrEqual(0);
    const end = src.indexOf("await test.step(", start + 1);
    const step = src.slice(start, end < 0 ? undefined : end);
    expect(step).toMatch(/await page\.goto\("\/app\/commerce"\);\s*await expectSalesFiguresLoaded\(page\);/);
    expect(step, "no fixed delay in the Sales step").not.toMatch(/settle\(|waitForTimeout/);
    expect(step, "nothing caught").not.toMatch(SWALLOW);
    expect(step, "no branch can skip the hero's checks (a Snapshot still loading skipped them)").not.toMatch(SWEEP_BRANCH);
    expect(step, "never all of main: the chip's figure could satisfy the hero's checks (round 2, B3)").not.toMatch(/locator\("main"\)(\.first\(\))?\.innerText\(\)|mainText\(/);
    expect(step).toMatch(/getByTestId\("commerce-kpi-strip"\)\.innerText\(\)/);
    const hero = waitAt(step, /^hero\s*,/, ".toBeVisible()");
    expect(step).toMatch(/const hero = main\.getByTestId\("sales-revenue-hero"\);/);
    expect(hero, "the hero is drawn before it is read").toBeGreaterThanOrEqual(0);
    expect(step.indexOf("await hero.innerText()"), "the hero is read alone, once drawn").toBeGreaterThan(hero);
    expect(step, "the chip says received this month").toMatch(/getByTestId\("commerce-revenue-pulse"\)/);
    expect(step).toMatch(/received this month/);
    expect(step, "and never collected").toMatch(/not\.toContainText\("collected"\)/);
    expect(src, "the sweep's one-read helper over main is gone").not.toMatch(/async function mainText\(/);
  });

  it("J6 first asserts through the API that its member's revenue level is none, then opens Sales too, waits for the strip's no-access state and rejects compact zeros and 0%", () => {
    const j6 = testSource("j-team.spec.ts", "J6 ");
    const access = j6.search(/api<\{ modules: Record<string, string> \}>\(request, staff, "GET", `\/identity\/businesses\/\$\{owner\.businessId\}\/my-access`\)/);
    const none = j6.search(/expect\(access\.modules\.revenue, "[^"]*"\)\.toBe\("none"\);/);
    expect(access, "J6 reads its member's my-access").toBeGreaterThanOrEqual(0);
    expect(none, "and asserts revenue none").toBeGreaterThan(access);
    expect(none, "before any screen is opened").toBeLessThan(j6.indexOf("page.goto("));
    expect(j6).toMatch(/\["Sales", "\/app\/commerce", "commerce-kpi-strip"\]/);
    expect(j6).toMatch(
      /main\.locator\(`\[data-testid="\$\{refusedBy\}"\]\[data-state="no-access"\], \[role="status"\]\[data-state="no-access"\]`\)\.first\(\)[\s\S]*?\.toBeVisible\(\);/,
    );
    expect(j6).toMatch(
      /main\.locator\(`\[data-testid="\$\{refusedBy\}"\]:not\(\[data-state="no-access"\]\)`\)[\s\S]*?\.toHaveCount\(0\);/,
    );
    const zero = j6.match(/const COMPACT_ZERO = \/(.*)\/;/);
    expect(zero, "J6 has its compact-zero pattern, case-sensitive (a /i would match any word before 0)").not.toBeNull();
    const re = new RegExp(zero![1]);
    for (const shown of ["REVENUE TTD 0 OWED", "Revenue TTD 0", "TTD0", "Conversion 0%", "USD 0"]) expect(re.test(shown), shown).toBe(true);
    for (const fine of ["TTD 0.00", "TTD 05", "TTD 0k", "TTD 0,5", "10%", "100%", "has 0 items", "TTD 400"]) expect(re.test(fine), fine).toBe(false);
    expect(j6).toMatch(/expect\.soft\(text, `\$\{screen\} [^`]*`\)\.not\.toMatch\(COMPACT_ZERO\);/);
  });
});

describe("FU-E2E-SETTLE-STEP-RESCOPE: N19 repeated-subject and N21 landmark-rescope negative controls", () => {
  it("N19: swapping the second command-queue-unavailable wait's matcher (or dropping await) fails allWaitsAt", () => {
    const body = helper("expectTodayLoaded");
    const subject = /^main\.getByTestId\("command-queue-unavailable"\)/;
    expect(allWaitsAt(body, subject, ".toHaveCount(0)")).toHaveLength(2);

    // Mutate only the SECOND occurrence's matcher to .toBeTruthy()
    const first = body.indexOf('command-queue-unavailable');
    const second = body.indexOf('command-queue-unavailable', first + 1);
    expect(second).toBeGreaterThan(first);
    const secondEnd = body.indexOf(".toHaveCount(0)", second);
    const mutatedMatcher = `${body.slice(0, secondEnd)}.toBeTruthy()${body.slice(secondEnd + ".toHaveCount(0)".length)}`;
    expect(allWaitsAt(mutatedMatcher, subject, ".toHaveCount(0)")).toEqual([]);

    // Drop await on the SECOND occurrence only
    const secondAwait = body.lastIndexOf("await ", second);
    const mutatedAwait = `${body.slice(0, secondAwait)}${body.slice(secondAwait + "await ".length)}`;
    expect(allWaitsAt(mutatedAwait, subject, ".toHaveCount(0)")).toEqual([]);
  });

  it("N21: every step-level wait subject is start-anchored to its receiver, and re-scoping C6/H3/L5 to another landmark fails", () => {
    for (const step of STEPS) {
      for (const [subject] of step.waits ?? []) {
        expect(subject.source.startsWith("^"), `${step.id}: subject ${subject} must be start-anchored to its receiver`).toBe(true);
      }
    }

    const c6 = STEPS.find((s) => s.id.startsWith("C6 "))!;
    const c6Real = beforeRead(c6.file, c6.read);
    const c6RescopedLoading = c6Real.replace('page.locator("main").first().getByText(', 'page.getByRole("tabpanel").getByText(');
    expect(waitAt(c6RescopedLoading, c6.waits![1][0], c6.waits![1][1])).toBe(-1);
    expect(c6RescopedLoading).not.toMatch(c6.wait);

    const c6RescopedAlert = c6Real.replace('page.locator("main").first().getByRole("alert")', 'page.locator("aside").getByRole("alert")');
    expect(waitAt(c6RescopedAlert, c6.waits![2][0], c6.waits![2][1])).toBe(-1);
    expect(c6RescopedAlert).not.toMatch(c6.wait);

    for (const prefix of ["H3 ", "L5 "]) {
      const step = STEPS.find((s) => s.id.startsWith(prefix))!;
      const real = beforeRead(step.file, step.read);
      const rescoped = real.replace('page.locator("main").first().getByTestId("recorded-payment-row")', 'page.locator("aside").getByTestId("recorded-payment-row")');
      expect(waitAt(rescoped, step.waits![0][0], step.waits![0][1]), `${prefix} rescoped waitAt`).toBe(-1);
      expect(rescoped, `${prefix} rescoped wait regex`).not.toMatch(step.wait);
    }
  });
});
