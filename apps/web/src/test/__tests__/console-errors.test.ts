/**
 * P297: the console.error check (src/test/console-errors.ts, installed by vitest.setup.ts) works, and no test file
 * steps around it by spying on or replacing console.error (a spy's mockImplementation would swallow the calls before
 * the recorder sees them).
 * Round 2 (review A): the recorder's own behaviour is checked on a recorder of its own (createConsoleErrorRecorder,
 * over a stand-in console), so no test here needs to clear the real one; the real one's clearing and checking live in
 * src/test/console-errors-harness.ts, which only vitest.setup.ts may import.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import * as publicApi from "../console-errors";
import {
  allowConsoleError, consoleErrors, createConsoleErrorRecorder, checkTestStart, checkTestEnd, checkFileEnd, isListed,
  CONSOLE_CHECK_PENDING, CONSOLE_CHECK_LAUNCH_EXCEPTIONS,
} from "../console-errors";

const SRC = join(__dirname, "..", "..");
const WEB = join(SRC, "..");
/**
 * Release 0 / proof-admission evidence files (named in scripts/proof-admission/manifests or release0-index.json):
 * they still silence console.error, and are not edited here, as an evidence file changes only under an owner ruling
 * (an r0_register AMEND). They are listed so that no other file can start silencing it.
 */
const EVIDENCE_NOT_EDITED = [
  "app/app/__tests__/release0-journey.test.tsx",
  "app/app/commerce/templates/__tests__/document-templates-refusal.test.tsx",
  "app/app/settings/business/__tests__/billing-tab-owner-only.test.tsx",
  "app/app/settings/business/payments-tab.spec.tsx",
  "app/app/templates/__tests__/templates-apply-refusal.test.tsx",
  "app/app/whatsapp/__tests__/whatsapp-status-access.test.tsx",
  "hooks/__tests__/use-genome-gate.test.ts",
];
/** Every source file under a directory (any JS or TS extension), node_modules and .next left out. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return ["node_modules", ".next"].includes(e.name) ? [] : sourceFiles(path);
    return e.isFile() && /\.(?:[cm]?[jt]sx?)$/.test(e.name) ? [path] : [];
  });
}
// review B F3: the console may be reached through globalThis or window, and the whole console may be stubbed; an
// alias (const c = console) is out of a text scan's reach, and is caught by the runtime check after every test
const CONSOLE = String.raw`(?:(?:globalThis|window|global|self)\s*\.\s*)?console`;
const SPY = new RegExp([
  String.raw`spyOn\(\s*${CONSOLE}\s*,\s*["'\`]error["'\`]\s*\)`,
  String.raw`${CONSOLE}\s*\.\s*error\s*=(?!=)`,
  String.raw`${CONSOLE}\s*\[\s*["'\`]error["'\`]\s*\]\s*=(?!=)`,
  String.raw`defineProperty\(\s*${CONSOLE}\s*,\s*["'\`]error["'\`]`,
  String.raw`stubGlobal\(\s*["'\`]console["'\`]`,
  String.raw`(?:globalThis|window|global|self)\s*\.\s*console\s*=(?!=)`,
].join("|"));
/**
 * Round 2: the files that may replace console.error, each with why. Everything else under apps/web (every test,
 * helper and setup file, any extension, in or outside src) may not.
 */
const MAY_REPLACE: Record<string, string> = {
  "src/test/console-errors.ts": "the recorder itself",
  "src/test/console-errors-harness.ts": "puts the console the recorder is installed on back after a test stubbed it (review B F3.4)",
  "src/components/dev-hmr-error-suppressor.ts": "product code, a no-op outside development (tests run with NODE_ENV=test); if a test ever ran it, the runtime check in vitest.setup.ts's afterEach would fail that test",
};

/** A recorder of its own, over a stand-in console (what the real one does to console, this does to `target`). */
function standIn() {
  const printed: string[] = [];
  const target = { error: (...args: unknown[]) => { printed.push(args.map(String).join(" ")); } };
  const rec = createConsoleErrorRecorder(target);
  rec.install();
  return { target, rec, printed };
}

describe("P297: the console.error check", () => {
  it("records each call, formatted as printed", () => {
    allowConsoleError(/^recorded 42 times$/);
    console.error("recorded %d times", 42);
    expect(consoleErrors()).toEqual(["recorded 42 times"]);
  });
  it("finds an undeclared call, and an allowance that matched nothing (on a recorder of its own)", () => {
    const { target, rec } = standIn();
    rec.beginTest();
    target.error("not declared");
    rec.allow(/never said/);
    expect(rec.endTest()).toEqual({ undeclared: ["not declared"], unused: ["/never said/"] });
  });
  it("round 2: a declared call is not printed; an undeclared one is", () => {
    const { target, rec, printed } = standIn();
    rec.beginTest();
    rec.allow(/^expected$/);
    target.error("expected");
    target.error("surprise");
    expect(printed).toEqual(["surprise"]);
    expect(rec.endTest()).toEqual({ undeclared: ["surprise"], unused: [] });
  });
  it("round 2: a call outside a test (module scope, beforeAll, or a late timer after the last check) is reported at the next test's start, and at the file's end", () => {
    const { target, rec } = standIn();
    target.error("at module scope"); // before any test
    expect(rec.beginTest()).toEqual(["at module scope"]);
    expect(rec.endTest()).toEqual({ undeclared: [], unused: [] });
    target.error("a late timer"); // after the test's check, before the next test
    expect(rec.beginTest()).toEqual(["a late timer"]);
    rec.endTest();
    target.error("after the last test"); // after the last test's check
    expect(rec.endFile()).toEqual(["after the last test"]);
    expect(rec.endFile(), "reported once").toEqual([]);
  });
  it("round 2: an allowance outside a test is refused (allowances are per test)", () => {
    const { rec } = standIn();
    expect(() => rec.allow(/x/)).toThrow(/inside a test/);
  });
  it("round 2: consoleErrors() is a frozen copy, not the live record", () => {
    allowConsoleError(/^frozen$/);
    console.error("frozen");
    const got = consoleErrors();
    expect(Object.isFrozen(got)).toBe(true);
    expect(() => (got as string[]).push("x")).toThrow();
    expect(consoleErrors()).toEqual(["frozen"]);
    expect(consoleErrors(), "a new copy each time").not.toBe(got);
  });
  it("round 2: a test cannot clear or check the real recorder (the public module exports no reset, problems or install)", () => {
    expect(Object.keys(publicApi).sort()).toEqual([
      "CONSOLE_CHECK_LAUNCH_EXCEPTIONS", "CONSOLE_CHECK_PENDING", "allowConsoleError", "checkFileEnd", "checkTestEnd",
      "checkTestStart", "consoleErrors", "createConsoleErrorRecorder", "isListed",
    ]);
    const importers = sourceFiles(WEB)
      .filter((f) => /console-errors-harness|keyflowos\.p297\.consoleErrors/.test(readFileSync(f, "utf8")))
      .map((f) => relative(WEB, f).split("\\").join("/"))
      .sort();
    expect(importers, "only the setup file (and the two recorder modules) may reach the real recorder's state").toEqual(
      ["src/test/__tests__/console-errors.test.ts", "src/test/console-errors-harness.ts", "src/test/console-errors.ts", "vitest.setup.ts"]);
  });
  it("round 2: an allowance that matches the empty string or an unrelated sentinel, or is stateful (g, y), is refused", () => {
    for (const bad of [/.*/, /(?:)/, /x?/, /^|a/, /unrelated/, /zzz/, /e/, /x/, /[\s\S]*/, /[\s\S]+/, /./, /expected/g, /expected/y]) {
      const { rec } = standIn();
      rec.beginTest();
      expect(() => rec.allow(bad), String(bad)).toThrow(/too wide|stateful/);
    }
    const { rec } = standIn();
    rec.beginTest();
    expect(() => rec.allow(/^Warning: An update to \w+ inside a test was not wrapped in act/)).not.toThrow();
  });
  it("round 2: the runtime check sees every replacement form (a spy, an assignment, defineProperty), and restore puts the recorder back", () => {
    for (const replace of [
      (t: { error: unknown }) => { t.error = () => {}; },
      (t: { error: unknown }) => { Object.defineProperty(t, "error", { value: () => {}, configurable: true, writable: true }); },
      (t: { error: unknown }) => { const real = t.error as (...a: unknown[]) => void; t.error = (...a: unknown[]) => real(...a); },
    ]) {
      const { target, rec } = standIn();
      expect(rec.isInstalled()).toBe(true);
      replace(target);
      expect(rec.isInstalled(), String(replace)).toBe(false);
      rec.restore();
      expect(rec.isInstalled()).toBe(true);
    }
  });
  it("review B F3.9: tests that overlap (describe.concurrent, it.concurrent) are refused: the recorder holds one test at a time", () => {
    const { rec } = standIn();
    rec.beginTest();
    expect(() => rec.beginTest()).toThrow(/overlap|concurrent/);
    const source = sourceFiles(SRC).filter((f) => !f.endsWith(join("test", "__tests__", "console-errors.test.ts")) && /\.(test|spec)\.[jt]sx?$/.test(f) && /\b(?:describe|it|test)\.concurrent\b|sequence\s*:\s*\{[^}]*concurrent\s*:\s*true/.test(readFileSync(f, "utf8")));
    expect(source.map((f) => relative(SRC, f)), "a concurrent test shares the recorder").toEqual([]);
    expect(readFileSync(join(WEB, "vitest.config.ts"), "utf8"), "the config runs tests concurrently").not.toMatch(/concurrent\s*:\s*true/);
  });
  it("round 2: the real console.error is the recorder in this test (vitest.setup.ts checks it after every test)", () => {
    expect(String(console.error)).toMatch(/recorder/);
  });
  it("no file under apps/web (tests in or outside src, any extension, helpers and setup) spies on or replaces console.error", () => {
    const self = join("test", "__tests__", "console-errors.test.ts");
    const offenders = sourceFiles(WEB)
      .filter((f) => !f.endsWith(self))
      .filter((f) => SPY.test(readFileSync(f, "utf8")))
      .map((f) => relative(WEB, f).split("\\").join("/"));
    const fromSrc = (f: string) => f.replace(/^src\//, "");
    expect(offenders.filter((f) => !(f in MAY_REPLACE) && !EVIDENCE_NOT_EDITED.includes(fromSrc(f))), "use allowConsoleError (src/test/console-errors.ts) instead").toEqual([]);
    // the exemptions are exactly the evidence files that still do (one converted under a ruling leaves the list)
    expect(offenders.filter((f) => EVIDENCE_NOT_EDITED.includes(fromSrc(f))).map(fromSrc).sort()).toEqual([...EVIDENCE_NOT_EDITED].sort());
    expect(offenders.filter((f) => f in MAY_REPLACE).sort(), "a named exemption no longer replaces console.error").toEqual(Object.keys(MAY_REPLACE).sort());
  });
  it("round 2: the scan's pattern sees each replacement form", () => {
    for (const line of [
      `vi.spyOn(console, "error")`, "vi.spyOn( console , 'error' )", "vi.spyOn(console, `error`)", "console.error = () => {}",
      "console . error=x", `console["error"] = x`, `Object.defineProperty(console, "error", {})`,
      // review B F3
      `vi.spyOn(globalThis.console, "error")`, `vi.spyOn(window.console, 'error')`, "globalThis.console.error = x",
      `vi.stubGlobal("console", { error() {} })`, "globalThis.console = fake",
    ]) {
      expect(SPY.test(line), line).toBe(true);
    }
    expect(SPY.test("console.error === x")).toBe(false);
  });
});

describe("P297: the files the check does not cover yet (CONSOLE_CHECK_PENDING)", () => {
  const listed = Object.keys(CONSOLE_CHECK_PENDING);
  it("every entry is a test file that exists, and names what clears it (a P297 act() batch, P358, or the evidence ruling)", () => {
    for (const f of listed) {
      // round 2: a file, not only a path that exists (a directory passes statSync)
      expect(statSync(join(SRC, f), { throwIfNoEntry: false })?.isFile(), `${f} is not a file`).toBe(true);
      expect(CONSOLE_CHECK_PENDING[f], f).toMatch(/^(P297 act\(\) batch [1-4]|P358 FU-SCREENS-SURVIVE-UNEXPECTED-DATA: |evidence: )/);
    }
  });
  it("the list is exactly the files that remain (one added fails here; a batch that lands removes its own)", () => {
    const batches = listed.filter((f) => CONSOLE_CHECK_PENDING[f].startsWith("P297 act() batch")).length;
    // shrank with each batch's commit, to 0 (batch 1: 55 to 40; batch 2: 40 to 25; batch 3: 25 to 10; batch 4: 10 to 0)
    expect(batches).toBe(0);
    expect(listed.length).toBe(CONSOLE_CHECK_LAUNCH_EXCEPTIONS.length);
    for (const f of CONSOLE_CHECK_LAUNCH_EXCEPTIONS) expect(listed, f).toContain(f);
  });
  it("round 2: the exact entries, named (a swap, or one added to both lists, fails here)", () => {
    expect([...listed].sort()).toEqual([
      "app/app/__tests__/newly-reachable-screens-mount.test.tsx",
      "app/app/__tests__/release0-journey.test.tsx",
      "app/app/commerce/templates/__tests__/document-templates-refusal.test.tsx",
      "app/app/settings/business/__tests__/billing-tab-owner-only.test.tsx",
      "app/app/settings/business/payments-tab.spec.tsx",
      "app/app/templates/__tests__/templates-apply-refusal.test.tsx",
      "app/app/whatsapp/__tests__/whatsapp-status-access.test.tsx",
      "hooks/__tests__/use-genome-gate.test.ts",
    ]);
    expect([...CONSOLE_CHECK_LAUNCH_EXCEPTIONS].sort()).toEqual([
      "app/app/__tests__/newly-reachable-screens-mount.test.tsx",
      "app/app/__tests__/release0-journey.test.tsx",
      "app/app/commerce/templates/__tests__/document-templates-refusal.test.tsx",
      "app/app/settings/business/__tests__/billing-tab-owner-only.test.tsx",
      "app/app/settings/business/payments-tab.spec.tsx",
      "app/app/templates/__tests__/templates-apply-refusal.test.tsx",
      "app/app/whatsapp/__tests__/whatsapp-status-access.test.tsx",
      "hooks/__tests__/use-genome-gate.test.ts",
    ]);
  });
  it("the evidence entries are the evidence files that still silence console.error, and nothing else", () => {
    expect(listed.filter((f) => CONSOLE_CHECK_PENDING[f].startsWith("evidence: ")).sort()).toEqual([...EVIDENCE_NOT_EDITED].sort());
  });
  // The launch gate (orchestrator ruling): the list holds only the named exceptions. Unconditional since P297's act()
  // batch 4 (it ran only under KF_LAUNCH_GATE=1 while the batches were still listed).
  it("launch gate: the list holds only the evidence files and newly-reachable-screens-mount (P358)", () => {
    expect(listed.filter((f) => !CONSOLE_CHECK_LAUNCH_EXCEPTIONS.includes(f))).toEqual([]);
  });
});

/**
 * Review B F1: the enforcement itself. The three checks vitest.setup.ts runs are the exported checkTestStart,
 * checkTestEnd and checkFileEnd (here on a recorder of their own; the setup passes the real one, through
 * console-errors-harness.ts), so a check that stops throwing, drops a kind of line, or exempts every file fails here; and
 * the setup's source is pinned to call them, in the right hooks.
 */
describe("P297 review B: the checks the setup runs", () => {
  const LISTED = join(SRC, "app/app/__tests__/release0-journey.test.tsx");
  const UNLISTED = join(SRC, "test/__tests__/console-errors.test.ts");
  it("isListed: a PENDING entry is listed, any other file is not (nor a path outside src)", () => {
    expect(isListed(LISTED, SRC)).toBe(true);
    expect(isListed(UNLISTED, SRC)).toBe(false);
    expect(isListed(join(WEB, "..", "elsewhere", "app/app/__tests__/release0-journey.test.tsx"), SRC)).toBe(false);
    expect(isListed(undefined, SRC)).toBe(false);
  });
  it("checkTestEnd throws on an undeclared call, for an unlisted file", () => {
    const { target, rec } = standIn();
    rec.beginTest();
    target.error("undeclared");
    expect(() => checkTestEnd(rec, { listed: false, consoleNow: target })).toThrow(/console\.error not declared: undeclared/);
  });
  it("checkTestEnd throws on an allowance that matched nothing, for an unlisted file", () => {
    const { target, rec } = standIn();
    rec.beginTest();
    rec.allow(/never said/);
    expect(() => checkTestEnd(rec, { listed: false, consoleNow: target })).toThrow(/allowConsoleError\(\/never said\/\) matched nothing/);
  });
  it("checkTestEnd reports both kinds together, and passes a clean test", () => {
    const { target, rec } = standIn();
    rec.beginTest();
    target.error("one");
    rec.allow(/two/);
    let message = "";
    try { checkTestEnd(rec, { listed: false, consoleNow: target }); } catch (e) { message = String(e); }
    expect(message).toMatch(/not declared: one/);
    expect(message).toMatch(/\/two\/\) matched nothing/);
    rec.beginTest();
    expect(() => checkTestEnd(rec, { listed: false, consoleNow: target })).not.toThrow();
  });
  it("checkTestEnd passes a listed file whatever it said (and still clears the test)", () => {
    const { target, rec } = standIn();
    rec.beginTest();
    target.error("undeclared");
    rec.allow(/never said/);
    expect(() => checkTestEnd(rec, { listed: true, consoleNow: target })).not.toThrow();
    rec.beginTest();
    expect(rec.said()).toEqual([]);
  });
  it("checkTestEnd throws when console.error was replaced, and puts the recorder back", () => {
    const { target, rec } = standIn();
    rec.beginTest();
    target.error = () => {};
    expect(() => checkTestEnd(rec, { listed: false, consoleNow: target })).toThrow(/console\.error was replaced/);
    expect(rec.isInstalled()).toBe(true);
  });
  it("review B F3.4: checkTestEnd throws when the console object itself was replaced (vi.stubGlobal(\"console\", …))", () => {
    const { target, rec } = standIn();
    rec.beginTest();
    expect(() => checkTestEnd(rec, { listed: false, consoleNow: { error: () => {} } })).toThrow(/console was replaced/);
    void target;
  });
  it("checkTestStart throws on a call made outside a test, for an unlisted file, and not for a listed one", () => {
    const a = standIn();
    a.target.error("at import");
    expect(() => checkTestStart(a.rec, { listed: false })).toThrow(/called outside a test[\s\S]*at import/);
    const b = standIn();
    b.target.error("at import");
    expect(() => checkTestStart(b.rec, { listed: true })).not.toThrow();
  });
  it("checkFileEnd throws on a call after the last test's check, and when console was left replaced", () => {
    const a = standIn();
    a.rec.beginTest();
    a.rec.endTest();
    a.target.error("in afterAll");
    expect(() => checkFileEnd(a.rec, { listed: false, consoleNow: a.target })).toThrow(/after the file's last test check[\s\S]*in afterAll/);
    const b = standIn();
    expect(() => checkFileEnd(b.rec, { listed: false, consoleNow: { error: () => {} } })).toThrow(/console was replaced/);
    const c = standIn();
    c.target.error("listed");
    expect(() => checkFileEnd(c.rec, { listed: true, consoleNow: c.target })).not.toThrow();
  });
  it("the setup runs the three checks, in beforeEach, afterEach and afterAll, through the harness", () => {
    const setup = readFileSync(join(WEB, "vitest.setup.ts"), "utf8");
    expect(setup).toMatch(/^installConsoleErrorRecorder\(\);$/m);
    expect(setup).toMatch(/^beforeEach\(\(\) => startTest\(testFile\(\)\)\);$/m);
    expect(setup).toMatch(/^afterEach\(\(\) => endTestCheck\(testFile\(\)\)\);$/m);
    expect(setup).toMatch(/^afterAll\(\(\) => endFileCheck\(testFile\(\)\)\);$/m);
    const harness = readFileSync(join(SRC, "test", "console-errors-harness.ts"), "utf8");
    expect(harness).toMatch(/export const startTest = \(testPath: string \| undefined\): void => checkTestStart\(recorder\(\), \{ listed: isListed\(testPath, SRC\) \}\);/);
    expect(harness).toMatch(/export const endTestCheck = \(testPath: string \| undefined\): void => checkTestEnd\(recorder\(\), \{ listed: isListed\(testPath, SRC\), consoleNow: putConsoleBack\(\) \}\);/);
    expect(harness).toMatch(/export const endFileCheck = \(testPath: string \| undefined\): void => checkFileEnd\(recorder\(\), \{ listed: isListed\(testPath, SRC\), consoleNow: putConsoleBack\(\) \}\);/);
  });
});

