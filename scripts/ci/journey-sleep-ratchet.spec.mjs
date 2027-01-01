/**
 * Journey fixed-sleep ratchet (packet JOURNEY-SPEC-RACES, FU-L-065 with
 * FU-L-026 and FU-L-010; RND-D-V1-JOURNEYS section 1 G3 and section 3.2).
 *
 * The live journeys (apps/web/e2e/journeys) were written against a quiet
 * machine: a fixed sleep (`settle(page, ms)`, which is `networkidle` plus
 * `page.waitForTimeout(ms)`, or a bare `waitForTimeout`) followed by a read
 * that does not retry. Under CI's two workers that read loses the race: I3
 * read `page.url()` before the link had landed, and `openMoney` counted
 * Money's doors once before they rendered (JOURNEYS-RED-ROOT-CAUSE-2026-12-02,
 * cluster C-RACE). Nothing forbade the pattern. Playwright's guidance is
 * web-first assertions (`toHaveURL`, `toHaveCount`, `expect.poll`) and no
 * `waitForTimeout` (https://playwright.dev/docs/best-practices); these rules
 * match eslint-plugin-playwright's `no-wait-for-timeout` and
 * `prefer-web-first-assertions`, which is not a dependency of the repo, so
 * this census keeps to the repo's `scripts/ci/*.spec.mjs` ratchet style.
 *
 * What it holds, over every .ts file under apps/web/e2e/journeys (comments
 * stripped):
 *   1. `settle(` call sites (the one `function settle(` definition excluded)
 *      equal SETTLE_CALLS_CEILING. More fails; fewer fails too, with the
 *      number to lower the ceiling to, so the ceiling follows every removal.
 *   2. `waitForTimeout` calls however written (`.waitForTimeout(`,
 *      `["waitForTimeout"](`, or a bare `waitForTimeout(`; the one inside
 *      settle's own body excluded) equal WAIT_FOR_TIMEOUT_CEILING, on the
 *      same terms.
 *      Both ceilings are shrink-only gate ledgers in scripts/os/ledger-sizes.mjs
 *      (journeys.settle_calls, journeys.wait_for_timeout_calls), so raising
 *      one fails gate-ledger-monotonic against main.
 *      Baselines on main 1be773a82: 88 and 30 (RND-D G3); 82 and 28 after
 *      JOURNEY-SPEC-RACES.
 *   3. No `setTimeout(` sleep: bare, or on `globalThis`, `window` or `self`
 *      (dot or bracket). `test.setTimeout` and other member calls are not
 *      sleeps.
 *   4. No read that does not retry, in the first argument of `expect(` or
 *      `expect.soft(`: a `.url()` call (use `await expect(page).toHaveURL`)
 *      or an awaited `.count()` (use `toHaveCount` or `expect.poll`).
 *   5. No `viewport` in a journeys `test.use(...)`: the phone and desktop
 *      projects set the viewport, and a spec that loops over its own runs each
 *      case four times (FU-L-010).
 *   6. (FU-E2E-RATCHET-ABORTSIGNAL) No other timer used as a sleep:
 *      `AbortSignal.timeout(` (dot or bracket; `await new Promise((r) =>
 *      AbortSignal.timeout(500).onabort = r)` sleeps), `setInterval(` bare or
 *      on `globalThis`, `window` or `self`, and any `timers/promises` or
 *      `node:timers/promises` module specifier (import, require or dynamic
 *      import). One site is allowed: the line directly under a
 *      `// journey-sleep-ratchet allow: coveringElement frame watchdog`
 *      comment in journey-helpers.ts, which must allow exactly one timer
 *      (coveringElement's 2 s watchdog, which never delays a result). The
 *      marker exempts nothing in any other file.
 *   7. (FU-E2E-RATCHET-BYPASSES) Rules 1, 2, 3 and 6 also match optional
 *      chaining (`setTimeout?.(`, `globalThis?.setInterval(`,
 *      `AbortSignal?.timeout(`, `AbortSignal.timeout?.(`,
 *      `page.waitForTimeout?.(`, `settle?.(`). Rule 6 also flags the `timers`
 *      and `node:timers` module specifiers (any import or require), and the
 *      non-timer waits `setImmediate(` and `queueMicrotask(` (bare or on
 *      `globalThis`, `window` or `self`), `Atomics.wait(` / `waitAsync(` and
 *      `scheduler.wait(`. The allow marker is pinned to content: only the
 *      exact statement ALLOWED_WATCHDOG, alone on the marked line, is allowed;
 *      any other timer under the marker is a finding, and the marker then
 *      fails as well.
 *   8. (FU-E2E-RATCHET-BYPASSES-2) Every call form above also matches a
 *      TypeScript non-null assertion (`setTimeout!(`, `settle!(`,
 *      `page.waitForTimeout!(`, `AbortSignal!.timeout(`, `window!["setTimeout"](`)
 *      and a parenthesised or comma callee (`(setTimeout)(`, `(0, setTimeout)(`,
 *      `(0, page.waitForTimeout)(`); `global` is an owner like `globalThis`
 *      (`global.setTimeout(`, `global.setInterval(`); and rule 6 flags
 *      `process.nextTick(`. Comments are stripped by scripts/os/lib.mjs
 *      stripComments, where a line comment ends at any JS line terminator
 *      (LF, CR, U+2028, U+2029), so code after a lone CR or U+2028 is scanned.
 *
 * Known limits (code review covers them): a sleep reached through an alias
 * (`const nap = settle`, `const w = page.waitForTimeout`, `const A = AbortSignal`,
 * `const st = setTimeout`, `setTimeout.call(...)`, `Reflect.apply(...)`), a
 * computed name (`globalThis['set' + 'Timeout']`, a computed `import(mod)`),
 * a destructured method (`const { waitForTimeout: w } = page`), a busy loop
 * against `Date.now()`, a timeout used as a sleep (`locator.waitFor({ timeout
 * }).catch()`, `expect.poll(..., { timeout }).catch()`), `requestAnimationFrame`
 * counting, Playwright's fake clock (`page.clock.runFor` advances fake time;
 * controlledClock's `advance` uses it, so it is not flagged), the allowed
 * `watchdog` signal awaited as a sleep elsewhere in its block, a read assigned
 * to a variable and asserted later, a regex literal with an unbalanced `(` or
 * `,` inside an expect's first argument (it can only widen the argument, so
 * it errs toward a finding), a regex literal that stripComments takes for
 * division (after `)`, as in `if (x) /\/*\/.test(s)`), so a `/*` inside it
 * hides code up to the next `*\/` (the lexer does not parse regex literals
 * fully; a full parse needs a dependency this pre-install gate cannot have),
 * chained or cast owners
 * (`globalThis.globalThis.setTimeout(`, `(globalThis as any).setTimeout(`),
 * and unicode escapes in identifiers (`set\u0054imeout(`).
 *
 * The scanner is checked against in-memory sources and against a planted copy
 * of the real folder below, so the ratchet cannot pass vacuously. node:
 * builtins only; it runs in ci-cd.yml's lint-and-typecheck job before install.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripComments } from '../os/lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const JOURNEYS_DIR = 'apps/web/e2e/journeys';
const HELPERS = 'journey-helpers.ts';

/** `settle(` call sites in the journeys; shrink-only. */
export const SETTLE_CALLS_CEILING = 82;
/** `.waitForTimeout(` calls in the journeys outside settle's own body; shrink-only. */
export const WAIT_FOR_TIMEOUT_CEILING = 0;

/** The marker comment that allows the one timer on the next line in journey-helpers.ts (coveringElement's watchdog). */
export const ALLOW_MARKER = 'journey-sleep-ratchet allow: coveringElement frame watchdog';
/** The one statement the marker allows, matched exactly on the line under it (FU-E2E-RATCHET-BYPASSES). */
export const ALLOWED_WATCHDOG = 'const watchdog = AbortSignal.timeout(2_000);';

const SETTLE_DEF_RE = /\bfunction\s+settle\s*\(/g;
/**
 * A call's `(`, after any TypeScript non-null `!`, cast (`as T` / `satisfies T`),
 * or `)` closing a parenthesised or comma callee, then an optional `?.` and
 * optional explicit TypeScript type arguments `<...>`: `f(x)`, `f?.(x)`,
 * `f!(x)`, `(f)(x)`, `(0, f)(x)`, `f<void>(x)`, `(f as any)(x)`
 * (FU-E2E-RATCHET-BYPASSES-2, FU-CI-GATE-HARDEN-3).
 */
const CALL = String.raw`(?:(?:\s*[!)])|(?:\s+(?:as|satisfies)\s+[^()\n;]+))*\s*(?:\?\.\s*)?(?:<[^<>()\n;]+>\s*)?\(`;
/** `.name`, `?.name`, `[ 'name' ]` or `?.[ 'name' ]`, each optionally after one or more non-null `!` (the quote is group 1). */
const member = (name) => String.raw`(?:!\s*)*(?:\??\.\s*(?:${name})|(?:\?\.\s*)?\[\s*(["'\x60])(?:${name})\1\s*\])`;
/** `name(` bare, or on `globalThis`, `window`, `self` or `global`; optional chaining and the CALL forms included. */
const globalCall = (name) => new RegExp(String.raw`(?<![\w$.])${name}${CALL}|(?<![\w$.])(?:globalThis|window|self|global)\s*${member(name)}${CALL}`, 'g');
/** `Owner.name(` with the owner not part of a longer name; optional chaining included. */
const memberCall = (owner, name) => new RegExp(String.raw`(?<![\w$])${owner}\s*${member(name)}${CALL}`, 'g');

const SETTLE_CALL_RE = new RegExp(String.raw`(?<![\w$.])settle${CALL}`, 'g');
const WAIT_RE = new RegExp(String.raw`(?:(?<![\w$])waitForTimeout|\[\s*(["'\x60])waitForTimeout\1\s*\])${CALL}`, 'g');
const BARE_TIMEOUT_RE = globalCall('setTimeout');
/** Rule 6: every other timer or wait that can serve as a sleep, by the kind its finding names. */
const TIMER_SLEEPS = [
  ['AbortSignal.timeout', memberCall('AbortSignal', 'timeout')],
  ['setInterval', globalCall('setInterval')],
  ['setImmediate', globalCall('setImmediate')],
  ['queueMicrotask', globalCall('queueMicrotask')],
  ['Atomics.wait', memberCall('Atomics', 'wait|waitAsync')],
  ['scheduler.wait', memberCall('scheduler', 'wait')],
  ['process.nextTick', memberCall('process', 'nextTick')],
  ['timers/promises', /(["'`])(?:node:)?timers\/promises\1/g],
  ['timers', /(["'`])(?:node:)?timers\1/g],
];
const EXPECT_RE = /(?<![\w$.])expect(?:\s*\.\s*soft)?\s*\(/g;
const TEST_USE_RE = /(?<![\w$.])test\s*\.\s*use\s*\(/g;

function lineOf(src, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (src[i] === '\n') line++;
  return line;
}

/**
 * From `open` (the index just after an opening `(`), the text of the first
 * argument (to a depth-0 `,` or the matching `)`) or, with `whole`, of every
 * argument. Strings and template literals are skipped as units.
 */
function argumentText(src, open, whole = false) {
  let depth = 0;
  let i = open;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') {
      const q = c;
      i++;
      while (i < src.length && src[i] !== q) i += src[i] === '\\' ? 2 : 1;
      i++;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      if (depth === 0) return src.slice(open, i);
      depth--;
    } else if (c === ',' && depth === 0 && !whole) return src.slice(open, i);
    i++;
  }
  return src.slice(open);
}

/** [start, end) of settle's body in `src`, or null when `src` does not define settle. */
function settleBody(src) {
  SETTLE_DEF_RE.lastIndex = 0;
  const def = SETTLE_DEF_RE.exec(src);
  if (!def) return null;
  const params = argumentText(src, def.index + def[0].length, true);
  const brace = src.indexOf('{', def.index + def[0].length + params.length);
  if (brace < 0) return null;
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return [brace, i + 1];
  }
  return null;
}

/**
 * The census of `files` ({ rel, src } with `rel` relative to the journeys
 * folder). Pure: the planted and in-memory controls below call it directly.
 */
export function scan(files) {
  const out = {
    files: files.length,
    settleCalls: 0,
    settleDefinitions: [],
    waitForTimeoutCalls: 0,
    sleepsInSettle: 0,
    bareSetTimeout: [],
    unretriedReads: [],
    viewportUses: [],
    timerSleeps: [],
    allowMarkers: [],
    markedTimers: 0,
    allowedTimers: 0,
  };
  for (const { rel, src: raw } of files) {
    const src = stripComments(raw);
    SETTLE_DEF_RE.lastIndex = 0;
    const defs = [...src.matchAll(SETTLE_DEF_RE)];
    for (const d of defs) out.settleDefinitions.push(`${rel}:${lineOf(src, d.index)}`);
    out.settleCalls += [...src.matchAll(SETTLE_CALL_RE)].length - defs.length;

    const body = settleBody(src);
    for (const m of src.matchAll(WAIT_RE)) {
      if (body && m.index >= body[0] && m.index < body[1]) out.sleepsInSettle++;
      else out.waitForTimeoutCalls++;
    }
    for (const m of src.matchAll(BARE_TIMEOUT_RE)) out.bareSetTimeout.push(`${rel}:${lineOf(src, m.index)}`);

    const rawLines = raw.split(/\r?\n/);
    const isMarker = (l) => l !== undefined && l.trim() === `// ${ALLOW_MARKER}`;
    if (rel === HELPERS) rawLines.forEach((l, i) => isMarker(l) && out.allowMarkers.push(`${rel}:${i + 1}`));
    const srcLines = src.split(/\r?\n/);
    const timers = TIMER_SLEEPS.flatMap(([kind, re]) => [...src.matchAll(re)].map((m) => ({ kind, index: m.index }))).sort((a, b) => a.index - b.index);
    for (const { kind, index } of timers) {
      const line = lineOf(src, index);
      const marked = rel === HELPERS && isMarker(rawLines[line - 2]);
      if (marked) {
        out.markedTimers++;
        // The marker allows the watchdog statement itself, alone on its line, and nothing else (N2).
        if (kind === 'AbortSignal.timeout' && srcLines[line - 1].trim() === ALLOWED_WATCHDOG) {
          out.allowedTimers++;
          continue;
        }
      }
      out.timerSleeps.push(`${rel}:${line}: a timer sleep (${kind})${marked ? ` under the allow marker, which allows only \`${ALLOWED_WATCHDOG}\`` : ''}`);
    }

    for (const m of src.matchAll(EXPECT_RE)) {
      const first = argumentText(src, m.index + m[0].length);
      const what = /\.url\s*\(\s*\)/.test(first)
        ? 'a .url() read (use await expect(page).toHaveURL)'
        : /\bawait\b[\s\S]*\.count\s*\(\s*\)/.test(first)
          ? 'an awaited .count() read (use toHaveCount or expect.poll)'
          : null;
      if (what) out.unretriedReads.push(`${rel}:${lineOf(src, m.index)}: ${what}: expect(${first.replace(/\s+/g, ' ').trim()})`);
    }
    for (const m of src.matchAll(TEST_USE_RE)) {
      if (/\bviewport\b/.test(argumentText(src, m.index + m[0].length, true))) out.viewportUses.push(`${rel}:${lineOf(src, m.index)}`);
    }
  }
  return out;
}

/** What is wrong with a census against the ceilings (empty when nothing is). */
export function problems(result, ceilings = { settle: SETTLE_CALLS_CEILING, wait: WAIT_FOR_TIMEOUT_CEILING }) {
  const out = [];
  if (result.settleDefinitions.length !== 1) {
    out.push(`expected exactly one settle definition (in ${HELPERS}), found ${JSON.stringify(result.settleDefinitions)}: the census cannot tell the helper from its calls`);
  }
  if (result.sleepsInSettle > 1) out.push(`settle's own body has ${result.sleepsInSettle} waitForTimeout calls; expected at most 1`);
  const pair = [
    ['settle( call sites', result.settleCalls, ceilings.settle, 'SETTLE_CALLS_CEILING'],
    ['waitForTimeout( calls outside settle', result.waitForTimeoutCalls, ceilings.wait, 'WAIT_FOR_TIMEOUT_CEILING'],
  ];
  for (const [what, n, ceiling, name] of pair) {
    if (n > ceiling) out.push(`${what}: ${n}, above the ceiling ${ceiling}. Wait on a condition instead (toBeVisible, toHaveURL, toHaveCount, expect.poll, locator.waitFor)`);
    else if (n < ceiling) out.push(`${what}: ${n}, below the ceiling ${ceiling}. Lower ${name} to ${n} (the ceiling only shrinks)`);
  }
  for (const at of result.bareSetTimeout) out.push(`${at}: a bare setTimeout sleep`);
  for (const t of result.timerSleeps) out.push(t);
  if (result.allowMarkers.length > 0 && (result.allowMarkers.length !== 1 || result.markedTimers !== 1 || result.allowedTimers !== 1)) {
    out.push(`${HELPERS}: "${ALLOW_MARKER}" (at ${result.allowMarkers.join(', ')}) (it allows only \`${ALLOWED_WATCHDOG}\`, found ${result.allowedTimers}) allows exactly one timer site; found ${result.markedTimers}`);
  }
  for (const r of result.unretriedReads) out.push(`${r}`);
  for (const at of result.viewportUses) out.push(`${at}: test.use sets a viewport; the phone and desktop projects own it (FU-L-010)`);
  return out;
}

/** Every .ts file under `dir`, as { rel, src }, sorted by path. */
export function readJourneys(dir = path.join(ROOT, JOURNEYS_DIR)) {
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith('.ts')) files.push({ rel: path.relative(dir, p).split(path.sep).join('/'), src: fs.readFileSync(p, 'utf8') });
    }
  };
  walk(dir);
  return files.sort((a, b) => a.rel.localeCompare(b.rel));
}

const HELPER_SRC = [
  'export async function settle(page: Page, ms = 3_000): Promise<void> {',
  '  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});',
  '  await page.waitForTimeout(ms);',
  '}',
].join('\n');
/**
 * Memoised on first call, which is inside an `it`: the journeys are read by the
 * tests that use them, never in a `describe` callback. Under Node 22 a throw
 * there (a moved or missing journeys folder) reports `# fail 0` and exits 0,
 * so the gate passed when it could not read its input
 * (FU-CI-SPEC-SUITE-THROW-EXITS-0). A throw is not cached: each test fails.
 */
const lazy = (fn) => {
  let done = false;
  let value;
  return () => {
    if (!done) {
      value = fn();
      done = true;
    }
    return value;
  };
};
const memory = (...specs) => [{ rel: HELPERS, src: HELPER_SRC }, ...specs.map((src, i) => ({ rel: `x${i}.spec.ts`, src }))];

describe('JOURNEY-SPEC-RACES: the journeys against the fixed-sleep ratchet', () => {
  const real = lazy(() => scan(readJourneys()));

  it('reads the real journeys folder (not vacuous)', () => {
    const result = real();
    assert.ok(result.files >= 15, `expected at least 15 .ts files under ${JOURNEYS_DIR}, found ${result.files}`);
    assert.deepEqual(result.settleDefinitions, [`${HELPERS}:${result.settleDefinitions[0]?.split(':')[1]}`]);
    assert.equal(result.sleepsInSettle, 1, "settle's own waitForTimeout is found (and excluded)");
    assert.equal(result.allowedTimers, 1, "coveringElement's AbortSignal.timeout watchdog is found (and allowed)");
    assert.ok(result.settleCalls > 0 && result.waitForTimeoutCalls === WAIT_FOR_TIMEOUT_CEILING);
  });

  it('holds every rule', () => {
    const found = problems(real());
    assert.deepEqual(found, [], `\n${found.join('\n')}\n`);
  });

  it('both ceilings are registered as shrink-only gate ledgers', async () => {
    const { LEDGERS } = await import('../os/ledger-sizes.mjs');
    const pick = (name) => {
      const l = LEDGERS.find((x) => x.name === name);
      return l && { file: l.file, constant: l.constant, kind: l.kind, direction: l.direction };
    };
    assert.deepEqual(pick('journeys.settle_calls'), { file: 'scripts/ci/journey-sleep-ratchet.spec.mjs', constant: 'SETTLE_CALLS_CEILING', kind: 'number', direction: 'shrink' });
    assert.deepEqual(pick('journeys.wait_for_timeout_calls'), { file: 'scripts/ci/journey-sleep-ratchet.spec.mjs', constant: 'WAIT_FOR_TIMEOUT_CEILING', kind: 'number', direction: 'shrink' });
  });

  it('runs in ci-cd.yml before pnpm install', () => {
    const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci-cd.yml'), 'utf8').split(/\r?\n/);
    const run = ci.findIndex((l) => !/^\s*#/.test(l) && /^\s*(-\s+)?run:\s*node\s+--test\b.*\bscripts\/ci\/journey-sleep-ratchet\.spec\.mjs\b/.test(l));
    const install = ci.findIndex((l) => /^\s*(-\s+)?run:\s*pnpm install\b/.test(l));
    assert.ok(run >= 0, 'a node --test run line in ci-cd.yml names scripts/ci/journey-sleep-ratchet.spec.mjs');
    assert.ok(install >= 0 && run < install, 'it runs before pnpm install');
  });
});

describe('JOURNEY-SPEC-RACES: planted self-test (a copy of the real folder with one sleep added)', () => {
  const plant = (edit) => {
    const tmp = fs.mkdtempSync(path.join(tmpdir(), 'kf-journey-sleeps-'));
    try {
      for (const { rel, src } of readJourneys()) {
        const p = path.join(tmp, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, src);
      }
      edit(tmp);
      return problems(scan(readJourneys(tmp)));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  };
  const base = lazy(() => problems(scan(readJourneys())));
  const added = (found) => found.filter((p) => !base().includes(p));

  it('a new settle( call fails', () => {
    const found = plant((tmp) => fs.appendFileSync(path.join(tmp, 'planted.spec.ts'), 'export async function f(page) { await settle(page, 500); }\n'));
    assert.ok(found.some((p) => p.startsWith('settle( call sites:') && p.includes('above the ceiling')), found.join('\n'));
  });

  it('a new waitForTimeout( call fails', () => {
    const found = plant((tmp) => fs.appendFileSync(path.join(tmp, 'planted.spec.ts'), 'export async function f(page) { await page.waitForTimeout(500); }\n'));
    assert.ok(found.some((p) => p.startsWith('waitForTimeout( calls outside settle:') && p.includes('above the ceiling')), found.join('\n'));
  });

  it('a waitForTimeout written another way (bracket or bare) fails', () => {
    for (const call of ['await page["waitForTimeout"](500);', "await page[ 'waitForTimeout' ](500);", 'await waitForTimeout(500);']) {
      const found = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), `export async function f(page) { ${call} }\n`));
      assert.ok(found.some((p) => p.startsWith('waitForTimeout( calls outside settle:') && p.includes('above the ceiling')), `${call}\n${found.join('\n')}`);
    }
  });

  it('a setTimeout sleep on globalThis, window or self fails', () => {
    for (const call of ['globalThis.setTimeout(r, 900)', 'window.setTimeout(r, 900)', 'self["setTimeout"](r, 900)', 'setTimeout(r, 900)']) {
      const found = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), `await new Promise((r) => ${call});\n`));
      assert.deepEqual(added(found), ['planted.spec.ts:1: a bare setTimeout sleep'], call);
    }
  });

  it('FU-E2E-RATCHET-ABORTSIGNAL: an AbortSignal.timeout, setInterval or timers/promises sleep fails', () => {
    for (const [line, kind] of [
      ["await new Promise((r) => AbortSignal.timeout(500).addEventListener('abort', r));", 'AbortSignal.timeout'],
      ['await new Promise((r) => { AbortSignal.timeout(500).onabort = r; });', 'AbortSignal.timeout'],
      ['await new Promise((r) => globalThis.AbortSignal["timeout"](500).onabort = r);', 'AbortSignal.timeout'],
      ['await new Promise((r) => { const t = setInterval(() => { clearInterval(t); r(); }, 500); });', 'setInterval'],
      ['await new Promise((r) => window.setInterval(r, 500));', 'setInterval'],
      ["import { setTimeout as nap } from 'node:timers/promises';", 'timers/promises'],
      ['const { setTimeout: nap } = require("timers/promises");', 'timers/promises'],
      ["await (await import('node:timers/promises')).setTimeout(500);", 'timers/promises'],
    ]) {
      const found = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), `${line}\n`));
      assert.deepEqual(added(found), [`planted.spec.ts:1: a timer sleep (${kind})`], line);
    }
  });

  it('FU-E2E-RATCHET-ABORTSIGNAL: the allow marker exempts only the coveringElement site in journey-helpers.ts', () => {
    const marked = `// ${ALLOW_MARKER}\nawait new Promise((r) => AbortSignal.timeout(500).onabort = r);\n`;
    // The same marker in any other file exempts nothing.
    const elsewhere = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), marked));
    assert.deepEqual(added(elsewhere), ['planted.spec.ts:2: a timer sleep (AbortSignal.timeout)']);
    // A second marked site in journey-helpers.ts fails too: the allowance is one site.
    const second = plant((tmp) => fs.appendFileSync(path.join(tmp, HELPERS), `\n${marked}`));
    assert.ok(second.some((p) => p.startsWith(`${HELPERS}:`) && p.endsWith('allows exactly one timer site; found 2')), second.join('\n'));
    // An unmarked timer in journey-helpers.ts fails.
    const unmarked = plant((tmp) => fs.appendFileSync(path.join(tmp, HELPERS), '\nawait new Promise((r) => setInterval(r, 5));\n'));
    assert.ok(unmarked.some((p) => p.startsWith(`${HELPERS}:`) && p.endsWith('a timer sleep (setInterval)')), unmarked.join('\n'));
    // Removing the watchdog leaves a stale marker, which fails.
    const stale = plant((tmp) => {
      const p = path.join(tmp, HELPERS);
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/AbortSignal\.timeout\(/, 'makeSignal('));
    });
    assert.ok(stale.some((p) => p.endsWith('allows exactly one timer site; found 0')), stale.join('\n'));
  });

  it('FU-E2E-RATCHET-BYPASSES: optional-chained, timers-module and non-timer sleeps fail', () => {
    for (const [line, want] of [
      ['await new Promise((r) => setTimeout?.(r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => globalThis?.setTimeout(r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => window?.["setTimeout"]?.(r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => globalThis?.setInterval(r, 500));', 'a timer sleep (setInterval)'],
      ['await new Promise((r) => setInterval?.(r, 500));', 'a timer sleep (setInterval)'],
      ['await new Promise((r) => AbortSignal?.timeout(500).onabort = r);', 'a timer sleep (AbortSignal.timeout)'],
      ['await new Promise((r) => AbortSignal.timeout?.(500).onabort = r);', 'a timer sleep (AbortSignal.timeout)'],
      ["const { setTimeout: nap } = require('timers');", 'a timer sleep (timers)'],
      ['const nap = require("node:timers").promises.setTimeout;', 'a timer sleep (timers)'],
      ["import { setTimeout as nap } from 'node:timers';", 'a timer sleep (timers)'],
      ["import * as t from 'timers';", 'a timer sleep (timers)'],
      ['Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);', 'a timer sleep (Atomics.wait)'],
      ['await new Promise((r) => setImmediate(r));', 'a timer sleep (setImmediate)'],
      ['await new Promise((r) => queueMicrotask(r));', 'a timer sleep (queueMicrotask)'],
      ['await scheduler.wait(500);', 'a timer sleep (scheduler.wait)'],
    ]) {
      const found = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), `${line}\n`));
      assert.deepEqual(added(found), [`planted.spec.ts:1: ${want}`], line);
    }
    for (const call of ['await page.waitForTimeout?.(500);', 'await page?.["waitForTimeout"]?.(500);', 'await waitForTimeout?.(500);']) {
      const found = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), `export async function f(page) { ${call} }\n`));
      assert.ok(found.some((p) => p.startsWith('waitForTimeout( calls outside settle:') && p.includes('above the ceiling')), `${call}\n${found.join('\n')}`);
    }
    const settled = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), 'export async function f(page) { await settle?.(page, 500); }\n'));
    assert.ok(settled.some((p) => p.startsWith('settle( call sites:') && p.includes('above the ceiling')), settled.join('\n'));
  });

  it('FU-CI-SUITE-PROBE-HARDEN: non-null, global, parenthesised and comma callees and process.nextTick fail', () => {
    for (const [line, want] of [
      ['await new Promise((r) => setTimeout!(r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => globalThis!.setTimeout(r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => window!["setTimeout"](r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => global.setTimeout(r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => global?.["setTimeout"](r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => (setTimeout)(r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => (0, setTimeout)(r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => (0, globalThis.setTimeout)(r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => ((setTimeout))!(r, 900));', 'a bare setTimeout sleep'],
      ['await new Promise((r) => global.setInterval(r, 500));', 'a timer sleep (setInterval)'],
      ['await new Promise((r) => (0, setInterval)(r, 500));', 'a timer sleep (setInterval)'],
      ['await new Promise((r) => AbortSignal!.timeout(500).onabort = r);', 'a timer sleep (AbortSignal.timeout)'],
      ['await new Promise((r) => AbortSignal.timeout!(500).onabort = r);', 'a timer sleep (AbortSignal.timeout)'],
      ['await new Promise((r) => (0, AbortSignal.timeout)(500).onabort = r);', 'a timer sleep (AbortSignal.timeout)'],
      ['await new Promise((r) => process.nextTick(r));', 'a timer sleep (process.nextTick)'],
      ['await new Promise((r) => process?.["nextTick"]!(r));', 'a timer sleep (process.nextTick)'],
      ['await new Promise((r) => global.setImmediate(r));', 'a timer sleep (setImmediate)'],
    ]) {
      const found = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), `${line}\n`));
      assert.deepEqual(added(found), [`planted.spec.ts:1: ${want}`], line);
    }
    for (const call of ['await page.waitForTimeout!(500);', 'await page!.waitForTimeout!(500);', 'await (0, page.waitForTimeout)(500);', 'await (page.waitForTimeout)(500);']) {
      const found = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), `export async function f(page) { ${call} }\n`));
      assert.ok(found.some((p) => p.startsWith('waitForTimeout( calls outside settle:') && p.includes('above the ceiling')), `${call}\n${found.join('\n')}`);
    }
    for (const call of ['await settle!(page, 500);', 'await (settle)(page, 500);', 'await (0, settle)(page, 500);']) {
      const found = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), `export async function f(page) { ${call} }\n`));
      assert.ok(found.some((p) => p.startsWith('settle( call sites:') && p.includes('above the ceiling')), `${call}\n${found.join('\n')}`);
    }
  });

  it('FU-CI-SUITE-PROBE-HARDEN: a line comment ends at U+2028, U+2029 or a lone CR, as in JS, so code after it is scanned', () => {
    for (const end of ['\u2028', '\u2029', '\r']) {
      const found = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), `// a note${end}await new Promise((r) => setTimeout(r, 900));\n`));
      assert.deepEqual(added(found), ['planted.spec.ts:1: a bare setTimeout sleep'], JSON.stringify(end));
    }
  });

  it('FU-E2E-RATCHET-BYPASSES: the allow marker is pinned to the watchdog text, not its position (N2)', () => {
    const swap = (to) => plant((tmp) => {
      const p = path.join(tmp, HELPERS);
      const src = fs.readFileSync(p, 'utf8');
      assert.ok(src.includes(ALLOWED_WATCHDOG), 'the real watchdog line is present');
      fs.writeFileSync(p, src.replace(ALLOWED_WATCHDOG, to));
    });
    for (const [to, kind] of [
      ['await new Promise((r) => setInterval(r, 500));', 'setInterval'],
      ['const watchdog = AbortSignal.timeout(60_000);', 'AbortSignal.timeout'],
      ['await new Promise((r) => AbortSignal.timeout(2_000).onabort = r);', 'AbortSignal.timeout'],
      ['const watchdog = AbortSignal.timeout(2_000); const nap = AbortSignal.timeout(2_000);', 'AbortSignal.timeout'],
    ]) {
      const found = swap(to);
      assert.ok(found.some((p) => p.startsWith(`${HELPERS}:`) && p.includes(`a timer sleep (${kind}) under the allow marker`)), `${to}\n${found.join('\n')}`);
      assert.ok(found.some((p) => p.startsWith(`${HELPERS}:`) && p.includes('allows exactly one timer site')), `${to}\n${found.join('\n')}`);
    }
  });

  it('a new read that does not retry fails, naming its file and line', () => {
    const found = plant((tmp) => {
      fs.mkdirSync(path.join(tmp, 'sub'), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'sub', 'planted.spec.ts'), '\n\nexpect(page.url()).toMatch(/x/);\n');
    });
    assert.deepEqual(added(found), ['sub/planted.spec.ts:3: a .url() read (use await expect(page).toHaveURL): expect(page.url())']);
  });

  it('a viewport loop in a journeys spec fails', () => {
    const found = plant((tmp) => fs.writeFileSync(path.join(tmp, 'planted.spec.ts'), 'for (const viewport of [{ width: 375, height: 812 }]) {\n  test.use({ viewport });\n}\n'));
    assert.deepEqual(added(found), ['planted.spec.ts:2: test.use sets a viewport; the phone and desktop projects own it (FU-L-010)']);
  });

  it('removing one settle( call fails until the ceiling is lowered to match', () => {
    const real = scan(readJourneys());
    const found = plant((tmp) => {
      const victim = readJourneys(tmp).find((f) => f.rel !== HELPERS && /(?<![\w$.])settle\s*\(/.test(stripComments(f.src)));
      const p = path.join(tmp, victim.rel);
      fs.writeFileSync(p, victim.src.replace(/(?<![\w$.])settle(\s*\()/, 'void$1'));
    });
    assert.ok(
      found.some((p) => p.startsWith(`settle( call sites: ${real.settleCalls - 1}, below the ceiling`) && p.includes(`Lower SETTLE_CALLS_CEILING to ${real.settleCalls - 1}`)),
      found.join('\n'),
    );
  });
});

describe('JOURNEY-SPEC-RACES: the scanner against in-memory sources', () => {
  it('counts settle( calls, not the definition; and waitForTimeout outside settle only', () => {
    const r = scan(memory('await settle(page);\nawait settle(page, 1_000);\nawait page.waitForTimeout(500);\n'));
    assert.equal(r.settleCalls, 2);
    assert.deepEqual(r.settleDefinitions, [`${HELPERS}:1`]);
    assert.equal(r.sleepsInSettle, 1);
    assert.equal(r.waitForTimeoutCalls, 1);
  });

  it('does not count commented-out sleeps, member calls named settle, or test.setTimeout', () => {
    const r = scan(memory('// await settle(page);\n/* page.waitForTimeout(9) */\npromise.settle(x);\ntest.setTimeout(60_000);\nconst unsettle = (x) => x; unsettle(1);\n'));
    assert.equal(r.settleCalls, 0);
    assert.equal(r.waitForTimeoutCalls, 0);
    assert.deepEqual(r.bareSetTimeout, []);
  });

  it('fails above a ceiling and below it, naming the number to lower it to', () => {
    const r = scan(memory('await settle(page);\nawait settle(page);\nawait page.waitForTimeout(1);\n'));
    assert.deepEqual(problems(r, { settle: 1, wait: 1 }).map((p) => p.split('.')[0]), ['settle( call sites: 2, above the ceiling 1']);
    const low = problems(r, { settle: 3, wait: 1 });
    assert.equal(low.length, 1);
    assert.match(low[0], /below the ceiling 3\. Lower SETTLE_CALLS_CEILING to 2/);
    assert.deepEqual(problems(r, { settle: 2, wait: 1 }), []);
  });

  it('flags a bare setTimeout sleep, and one on globalThis, window or self, but not test.setTimeout or another member', () => {
    const r = scan(memory([
      'await new Promise((r) => setTimeout(r, 500));',
      'await new Promise((r) => globalThis.setTimeout(r, 500));',
      'await new Promise((r) => window [ "setTimeout" ] (r, 500));',
      'test.setTimeout(60_000);',
      'clock.setTimeout(1);',
      'mywindow.setTimeout(1);',
    ].join('\n')));
    assert.deepEqual(r.bareSetTimeout, ['x0.spec.ts:1', 'x0.spec.ts:2', 'x0.spec.ts:3']);
  });

  it('FU-E2E-RATCHET-ABORTSIGNAL: flags AbortSignal.timeout, setInterval and timers/promises, not lookalikes', () => {
    const r = scan(memory([
      "await new Promise((r) => AbortSignal.timeout(500).addEventListener('abort', r));",
      'await new Promise((r) => AbortSignal [ `timeout` ] (500).onabort = r);',
      'await new Promise((r) => setInterval(r, 500));',
      'await new Promise((r) => self.setInterval(r, 500));',
      "import { setTimeout } from 'timers/promises';",
      'AbortSignal.any([a, b]);',
      'AbortSignal.abort();',
      'MyAbortSignal.timeout(1);',
      'clock.setInterval(1);',
      'const s = "timers/promisesque";',
      'test.setTimeout(60_000);',
    ].join('\n')));
    assert.deepEqual(r.timerSleeps, [
      'x0.spec.ts:1: a timer sleep (AbortSignal.timeout)',
      'x0.spec.ts:2: a timer sleep (AbortSignal.timeout)',
      'x0.spec.ts:3: a timer sleep (setInterval)',
      'x0.spec.ts:4: a timer sleep (setInterval)',
      'x0.spec.ts:5: a timer sleep (timers/promises)',
    ]);
  });

  it('FU-E2E-RATCHET-ABORTSIGNAL: the allow marker covers only the next line, only in journey-helpers.ts', () => {
    const r = scan(memory(`// ${ALLOW_MARKER}\nconst w = AbortSignal.timeout(2_000);\n`));
    assert.deepEqual(r.timerSleeps, ['x0.spec.ts:2: a timer sleep (AbortSignal.timeout)']);
    const helper = (extra) => scan([{ rel: HELPERS, src: `${HELPER_SRC}\n${extra}` }]);
    const ok = helper(`// ${ALLOW_MARKER}\nconst watchdog = AbortSignal.timeout(2_000);\n`);
    assert.deepEqual(ok.timerSleeps, []);
    assert.equal(ok.allowedTimers, 1);
    const gap = helper(`// ${ALLOW_MARKER}\n\nconst w = AbortSignal.timeout(2_000);\n`);
    assert.deepEqual(gap.timerSleeps, [`${HELPERS}:7: a timer sleep (AbortSignal.timeout)`]);
    assert.equal(gap.allowedTimers, 0);
  });

  it('FU-E2E-RATCHET-BYPASSES: flags optional-chained, timers-module and non-timer sleeps, not lookalikes', () => {
    const r = scan(memory([
      'await new Promise((r) => globalThis?.setInterval(r, 500));',
      'await new Promise((r) => AbortSignal?.timeout(500).onabort = r);',
      'await new Promise((r) => AbortSignal?.["timeout"]?.(500).onabort = r);',
      "const t = require('node:timers');",
      'import { setTimeout } from "timers";',
      'Atomics.wait(a, 0, 0, 500);',
      'globalThis?.setImmediate(r);',
      'queueMicrotask?.(r);',
      'await globalThis.scheduler.wait(500);',
      'const s = "timersque";',
      'const s2 = "my-timers";',
      'MyAtomics.wait(1);',
      'clock.setImmediateish(1);',
      'thing.queueMicrotask(1);',
      'scheduler.postTask(r);',
    ].join('\n')));
    assert.deepEqual(r.timerSleeps, [
      'x0.spec.ts:1: a timer sleep (setInterval)',
      'x0.spec.ts:2: a timer sleep (AbortSignal.timeout)',
      'x0.spec.ts:3: a timer sleep (AbortSignal.timeout)',
      'x0.spec.ts:4: a timer sleep (timers)',
      'x0.spec.ts:5: a timer sleep (timers)',
      'x0.spec.ts:6: a timer sleep (Atomics.wait)',
      'x0.spec.ts:7: a timer sleep (setImmediate)',
      'x0.spec.ts:8: a timer sleep (queueMicrotask)',
      'x0.spec.ts:9: a timer sleep (scheduler.wait)',
    ]);
    const t = scan(memory('setTimeout?.(r, 1);\nself?.setTimeout(r, 1);\nwindow?.["setTimeout"](r, 1);\ntest?.setTimeout(1);\n'));
    assert.deepEqual(t.bareSetTimeout, ['x0.spec.ts:1', 'x0.spec.ts:2', 'x0.spec.ts:3']);
    const w = scan(memory('await page.waitForTimeout?.(1);\nawait page?.["waitForTimeout"]?.(1);\nawait settle?.(page);\n'));
    assert.equal(w.waitForTimeoutCalls, 2);
    assert.equal(w.settleCalls, 1);
  });

  it('FU-E2E-RATCHET-BYPASSES: the allow marker allows only the exact watchdog line, once', () => {
    const helper = (line) => scan([{ rel: HELPERS, src: `${HELPER_SRC}\n  // ${ALLOW_MARKER}\n  ${line}\n` }]);
    const ok = helper(ALLOWED_WATCHDOG);
    assert.deepEqual([ok.timerSleeps, ok.allowedTimers, problems(ok, { settle: 0, wait: 0 })], [[], 1, []]);
    for (const line of [
      'const watchdog = AbortSignal.timeout(60_000);',
      'await new Promise((r) => AbortSignal.timeout(2_000).onabort = r);',
      'await new Promise((r) => setInterval(r, 500));',
      'const watchdog = AbortSignal.timeout(2_000); AbortSignal.timeout(9);',
    ]) {
      const r = helper(line);
      assert.equal(r.allowedTimers, 0, line);
      assert.ok(r.timerSleeps.length >= 1 && r.timerSleeps.every((t) => t.startsWith(`${HELPERS}:6: a timer sleep (`) && t.includes('under the allow marker')), `${line}\n${r.timerSleeps.join('\n')}`);
      assert.ok(problems(r, { settle: 0, wait: 0 }).length >= 2, line);
    }
  });

  it('FU-CI-SUITE-PROBE-HARDEN: flags non-null, global, parenthesised and comma callees and process.nextTick, not lookalikes', () => {
    const r = scan(memory([
      'setTimeout!(r, 1);',
      'global.setTimeout(r, 1);',
      '(0, setTimeout)(r, 1);',
      '(globalThis.setTimeout)(r, 1);',
      'myglobal.setTimeout(r, 1);',
      'global.setTimeoutish(r, 1);',
      'const t = setTimeout;',
      'x(setTimeout);',
      'if (a !== setTimeout) b();',
    ].join('\n')));
    assert.deepEqual(r.bareSetTimeout, ['x0.spec.ts:1', 'x0.spec.ts:2', 'x0.spec.ts:3', 'x0.spec.ts:4']);
    const t = scan(memory([
      'process.nextTick(r);',
      'globalThis.process.nextTick(r);',
      'AbortSignal!.timeout(1);',
      'global!.setInterval(r, 1);',
      'myprocess.nextTick(r);',
      'process.nextTickish(r);',
      'process.env.nextTick;',
    ].join('\n')));
    assert.deepEqual(t.timerSleeps, [
      'x0.spec.ts:1: a timer sleep (process.nextTick)',
      'x0.spec.ts:2: a timer sleep (process.nextTick)',
      'x0.spec.ts:3: a timer sleep (AbortSignal.timeout)',
      'x0.spec.ts:4: a timer sleep (setInterval)',
    ]);
    const w = scan(memory('await page.waitForTimeout!(1);\nawait (0, page.waitForTimeout)(1);\nawait settle!(page);\nawait (settle)(page);\nconst s = settle;\n'));
    assert.equal(w.waitForTimeoutCalls, 2);
    assert.equal(w.settleCalls, 2);
  });

  it('FU-CI-SUITE-PROBE-HARDEN: a line comment ends at U+2028, U+2029 or a lone CR, and not at another character', () => {
    const r = scan(memory('// a\u2028setTimeout(r, 1);\n// b\u2029setTimeout(r, 1);\n// c\rsetTimeout(r, 1);\n// d\u0085setTimeout(r, 1);\n// e\tsetTimeout(r, 1);\n'));
    assert.deepEqual(r.bareSetTimeout, ['x0.spec.ts:1', 'x0.spec.ts:2', 'x0.spec.ts:3']);
  });

  it('FU-CI-GATE-HARDEN-3: matches !! owners, explicit type arguments, and cast/satisfies callees', () => {
    const r = scan(memory([
      'globalThis!!.setTimeout(r, 1);',
      'AbortSignal!!.timeout(100);',
      'setTimeout<void>(r, 1);',
      '(setTimeout as unknown as Function)(r, 1);',
      '(window!!["setInterval"] satisfies Function)(r, 1);',
    ].join('\n')));
    assert.deepEqual(r.bareSetTimeout, ['x0.spec.ts:1', 'x0.spec.ts:3', 'x0.spec.ts:4']);
    assert.deepEqual(r.timerSleeps, [
      'x0.spec.ts:2: a timer sleep (AbortSignal.timeout)',
      'x0.spec.ts:5: a timer sleep (setInterval)',
    ]);
    const w = scan(memory([
      'await page.waitForTimeout<void>(1);',
      'await (page.waitForTimeout as any)(1);',
      'await settle<void>(page);',
      'await (settle as typeof settle)(page);',
    ].join('\n')));
    assert.equal(w.waitForTimeoutCalls, 2);
    assert.equal(w.settleCalls, 2);
  });

  it('counts waitForTimeout however it is called, but not a longer name', () => {
    const r = scan(memory('await page.waitForTimeout(1);\nawait page["waitForTimeout"](1);\nawait waitForTimeout(1);\nawait page.waitForTimeoutish(1);\nconst w = { waitForTimeout: 1 };\n'));
    assert.equal(r.waitForTimeoutCalls, 3);
  });

  it('flags expect(page.url()), expect.soft(new URL(x.url()).pathname) and expect(await x.count()), across lines', () => {
    const r = scan(memory([
      'expect(page.url(), "a, b (c)").toMatch(/x/);',
      'expect.soft(new URL(shop.url()).pathname, "m").toBe("/a");',
      'expect(await door.count(), `the door, ${a}`).toBeGreaterThan(0);',
      'expect.soft(',
      '  await main.getByRole("heading", { name: "x" }).count(),',
      '  "m",',
      ').toBe(0);',
    ].join('\n')));
    assert.deepEqual(r.unretriedReads.map((x) => x.split(': ')[0]), ['x0.spec.ts:1', 'x0.spec.ts:2', 'x0.spec.ts:3', 'x0.spec.ts:4']);
  });

  it('does not flag web-first assertions, polls, or a url/count outside the first argument', () => {
    const r = scan(memory([
      'await expect(page, "m").toHaveURL(/x/);',
      'await expect(door).toHaveCount(0);',
      'await expect.poll(() => door.count()).toBeGreaterThan(0);',
      'expect(offered, `lands on ${new URL(page.url()).pathname}`).toBe(1);',
      'expect(rows.length, `of ${await rows.count()}`).toBe(2);',
      'const n = await door.count();',
      'expect(lands.test(at)).toBe(true);',
    ].join('\n')));
    assert.deepEqual(r.unretriedReads, []);
  });

  it('flags a viewport in test.use, and not other test.use options', () => {
    const r = scan(memory([
      'test.use({ tenantOptions: { sells: "products" } });',
      'for (const viewport of [{ width: 1, height: 2 }]) {',
      '  test.use({',
      '    ...(viewport.width < 600 ? { viewport, isMobile: true } : { viewport }),',
      '  });',
      '}',
    ].join('\n')));
    assert.deepEqual(r.viewportUses, ['x0.spec.ts:3']);
  });

  it('fails closed when settle is not defined exactly once', () => {
    const none = scan([{ rel: 'a.spec.ts', src: 'await settle(page);\n' }]);
    assert.match(problems(none, { settle: 1, wait: 0 })[0], /exactly one settle definition/);
    const two = scan(memory(HELPER_SRC));
    assert.match(problems(two, { settle: 0, wait: 0 })[0], /exactly one settle definition/);
  });
});
