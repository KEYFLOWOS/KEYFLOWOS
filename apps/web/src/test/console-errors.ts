/**
 * P297 (false-green audit, FG-WEB-TESTS): a test fails on any console.error it did not declare. Tests had silenced
 * console.error (vi.spyOn(console, "error").mockImplementation(() => {})) and never looked at what was said, so an
 * error the code logged on the path under test passed unseen.
 *
 * vitest.setup.ts records every console.error. After each test, each call the test made must match a pattern the test
 * declared with allowConsoleError, or the test fails; and each declared pattern must have matched at least once (an
 * allowance that matches nothing is stale, and fails too). Nothing is allowed globally.
 *
 * Round 2 (review A):
 * - a call made outside a test (at module scope, in beforeAll or afterAll, or after a test's check, by a late timer)
 *   fails the file's next test at its start, or the file at its end (afterAll); a call made after the file's last hook
 *   (while the worker tears the environment down) is out of reach of any hook;
 * - allowances are per test (allowConsoleError outside a test throws), and one that matches the empty string or an
 *   unrelated sentinel, or is stateful (the g or y flag), is refused;
 * - consoleErrors() returns a frozen copy; the real recorder's reset, check and install are in
 *   console-errors-harness.ts, which only vitest.setup.ts imports (console-errors.test.ts pins it);
 * - after every test, vitest.setup.ts checks at run time that console.error is still the recorder (any spy,
 *   assignment or defineProperty), puts it back, and fails the test.
 * Review B:
 * - the checks the setup runs are checkTestStart, checkTestEnd and checkFileEnd below (tested on recorders of their own;
 *   the setup's calls are pinned), so a weakened check fails a test;
 * - a replaced console object (vi.stubGlobal("console", ...)) fails the test as a replaced console.error does, and is put
 *   back; an alias (const c = console; c.error = ...) is caught the same way, at run time, after the test;
 * - tests run one at a time (a test that starts while another is open, as describe.concurrent would, is refused);
 * - the limits, stated: a call is blamed on the test that is running when it is made, so a late timer from one test
 *   that fires inside the next fails the next (the error is still never passed); a call made after the file's last
 *   hook, while the worker tears the environment down, is out of reach of any hook.
 * console.warn is not recorded, by design: P297's ruling covers console.error, where React reports act() and
 * rendering errors; warnings (deprecations, library notices) are out of its scope (board P380).
 *
 * The recorder is a plain function installed once, not a vi spy, so vi.restoreAllMocks() in a test does not remove
 * it. Tests do not spy on console.error themselves (src/test/__tests__/console-errors.test.ts checks every file).
 */
import { format } from "node:util";
import { relative } from "node:path";

type Allowance = { pattern: RegExp; seen: number };
type Target = { error: (...args: unknown[]) => void };

/** Lines no allowance should match: one that matches any of them (or "") is too wide to mean anything. */
const SENTINELS = ["zzz unrelated", "x"];

/** A console.error recorder over a console (the real one is made by console-errors-harness.ts, over console). */
export function createConsoleErrorRecorder(target: Target) {
  let said: string[] = [];
  let outside: string[] = [];
  let allowed: Allowance[] = [];
  let inTest = false;
  let real: (...args: unknown[]) => void = () => {};
  function p297_console_error_recorder(...args: unknown[]) {
    const line = format(...args);
    if (!inTest) {
      outside.push(line);
      real(...args);
      return;
    }
    said.push(line);
    if (!allowed.some((a) => a.pattern.test(line))) real(...args);
  }
  const put = () => {
    Object.defineProperty(target, "error", { value: p297_console_error_recorder, writable: true, configurable: true, enumerable: true });
  };
  return {
    /** The console this recorder is installed on. */
    target,
    /** Puts the recorder in place of target.error (the one it replaces still prints anything not allowed). */
    install() {
      if (target.error === p297_console_error_recorder) return;
      real = target.error.bind(target);
      put();
    },
    isInstalled: () => target.error === p297_console_error_recorder,
    restore: put,
    allow(...patterns: RegExp[]) {
      if (!inTest) throw new Error("allowConsoleError is per test: call it inside a test (or in a beforeEach or afterEach)");
      for (const pattern of patterns) {
        if (pattern.global || pattern.sticky) {
          throw new Error(`allowConsoleError(${pattern}): a stateful pattern (g or y flag) matches by turns; drop the flag`);
        }
        if (pattern.test("") || SENTINELS.some((line) => pattern.test(line))) {
          throw new Error(`allowConsoleError(${pattern}) is too wide: it matches "" or one of ${JSON.stringify(SENTINELS)}`);
        }
        allowed.push({ pattern, seen: 0 });
      }
    },
    /** The calls this test has made so far, formatted as printed (a frozen copy). */
    said: (): readonly string[] => Object.freeze([...said]),
    /** Starts a test; answers the calls made outside a test since the last check. */
    beginTest(): string[] {
      if (inTest) throw new Error("P297 console.error check: tests overlap (describe.concurrent or it.concurrent): the recorder holds one test at a time");
      const out = outside;
      outside = [];
      said = [];
      allowed = [];
      inTest = true;
      return out;
    },
    /** Ends a test; answers its undeclared calls and the allowances that matched nothing. */
    endTest(): { undeclared: string[]; unused: string[] } {
      const undeclared: string[] = [];
      for (const line of said) {
        const match = allowed.find((a) => a.pattern.test(line));
        if (match) match.seen += 1;
        else undeclared.push(line);
      }
      const unused = allowed.filter((a) => a.seen === 0).map((a) => String(a.pattern));
      said = [];
      allowed = [];
      inTest = false;
      return { undeclared, unused };
    },
    /** The file's end: answers the calls made outside a test since the last check. */
    endFile(): string[] {
      const out = outside;
      outside = [];
      inTest = false;
      return out;
    },
  };
}
export type ConsoleErrorRecorder = ReturnType<typeof createConsoleErrorRecorder>;

const firstLine = (s: string) => s.split("\n")[0].slice(0, 300);
const fail = (lines: string[]) => {
  if (lines.length) throw new Error(`P297 console.error check:\n${lines.join("\n")}`);
};

/** Whether a test file (absolute path) is on the PENDING list, its path read from `srcRoot`. */
export function isListed(testPath: string | undefined, srcRoot: string): boolean {
  if (!testPath) return false;
  const rel = relative(srcRoot, testPath).split("\\").join("/");
  return !rel.startsWith("../") && Object.prototype.hasOwnProperty.call(CONSOLE_CHECK_PENDING, rel);
}

/** A test's start (beforeEach): fails on a call made outside a test since the last check, unless the file is listed. */
export function checkTestStart(rec: ConsoleErrorRecorder, { listed }: { listed: boolean }): void {
  const outside = rec.beginTest();
  if (listed) return;
  fail(outside.map((s) => `  called outside a test (at module scope, in beforeAll, or after the previous test's check, by a late timer): ${firstLine(s)}`));
}

/**
 * A test's end (afterEach): puts the recorder back if it was replaced, and fails, unless the file is listed, on a
 * replaced console.error or console object, an undeclared call, or an allowance that matched nothing.
 */
export function checkTestEnd(rec: ConsoleErrorRecorder, { listed, consoleNow }: { listed: boolean; consoleNow: unknown }): void {
  const replacedConsole = consoleNow !== rec.target;
  const inPlace = rec.isInstalled();
  if (!inPlace) rec.restore();
  const { undeclared, unused } = rec.endTest();
  if (listed) return;
  fail([
    ...(replacedConsole ? ["  console was replaced (vi.stubGlobal(\"console\", ...) or an assignment) and not put back"] : []),
    ...(inPlace ? [] : ["  console.error was replaced (a spy, an assignment or defineProperty) and not put back: use allowConsoleError"]),
    ...undeclared.map((s) => `  console.error not declared: ${firstLine(s)}`),
    ...unused.map((p) => `  allowConsoleError(${p}) matched nothing`),
  ]);
}

/** A file's end (afterAll): fails, unless the file is listed, on a call after the last test's check or a replaced console. */
export function checkFileEnd(rec: ConsoleErrorRecorder, { listed, consoleNow }: { listed: boolean; consoleNow: unknown }): void {
  const replacedConsole = consoleNow !== rec.target;
  const inPlace = rec.isInstalled();
  if (!inPlace) rec.restore();
  const outside = rec.endFile();
  if (listed) return;
  fail([
    ...(replacedConsole ? ["  console was replaced (in beforeAll or afterAll) and not put back"] : []),
    ...(inPlace ? [] : ["  console.error was replaced (in beforeAll or afterAll) and not put back"]),
    ...outside.map((s) => `  called after the file's last test check (afterAll, or a late timer): ${firstLine(s)}`),
  ]);
}

const KEY = Symbol.for("keyflowos.p297.consoleErrors");
const g = globalThis as unknown as Record<symbol, ConsoleErrorRecorder | undefined>;
const recorder = () => (g[KEY] ??= createConsoleErrorRecorder(console as unknown as Target));

/** Declares console.error output this test expects (each pattern must match at least one call). */
export function allowConsoleError(...patterns: RegExp[]): void {
  recorder().allow(...patterns);
}

/** Every console.error this test has made so far, formatted as printed (a frozen copy). */
export function consoleErrors(): readonly string[] {
  return recorder().said();
}

/**
 * P297 (orchestrator ruling, 2026-11-29): the test files the console.error check does not yet cover. A named, exact list
 * (src/test/__tests__/console-errors.test.ts pins it): every file not on it has zero tolerance. Each entry names what
 * clears it. P297's four act() batches have each removed their files: the list holds only the launch exceptions, the
 * Release 0 evidence files (waiting on the owner's r0_register ruling) and newly-reachable-screens-mount (P358), and
 * the launch gate (console-errors.test.ts) holds it there unconditionally.
 */
export const CONSOLE_CHECK_PENDING: Readonly<Record<string, string>> = {
  "app/app/__tests__/release0-journey.test.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/commerce/templates/__tests__/document-templates-refusal.test.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/settings/business/__tests__/billing-tab-owner-only.test.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/settings/business/payments-tab.spec.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/templates/__tests__/templates-apply-refusal.test.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/whatsapp/__tests__/whatsapp-status-access.test.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "hooks/__tests__/use-genome-gate.test.ts": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/__tests__/newly-reachable-screens-mount.test.tsx": "P358 FU-SCREENS-SURVIVE-UNEXPECTED-DATA: its act() warnings are fixed with the screens' crashes",
};

/** The entries that may stay on the list at launch (the launch-gate check allows these and nothing else). */
export const CONSOLE_CHECK_LAUNCH_EXCEPTIONS: readonly string[] = [
  "app/app/__tests__/release0-journey.test.tsx",
  "app/app/commerce/templates/__tests__/document-templates-refusal.test.tsx",
  "app/app/settings/business/__tests__/billing-tab-owner-only.test.tsx",
  "app/app/settings/business/payments-tab.spec.tsx",
  "app/app/templates/__tests__/templates-apply-refusal.test.tsx",
  "app/app/whatsapp/__tests__/whatsapp-status-access.test.tsx",
  "hooks/__tests__/use-genome-gate.test.ts",
  "app/app/__tests__/newly-reachable-screens-mount.test.tsx",
];
