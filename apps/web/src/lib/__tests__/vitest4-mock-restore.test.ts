/**
 * P400 (P378b): `vi.restoreAllMocks()` keeps the meaning the web's tests were written for, under vitest 4.
 *
 * In vitest 2.1.9 `vi.restoreAllMocks()` called mockRestore on every mock: it cleared each vi.fn's calls, put back the
 * implementation it was made with (dropping one set later), and restored every vi.spyOn original. From vitest 3 it only
 * restores vi.spyOn originals (@vitest/spy 4.1.12 `restoreAllMocks` runs MOCK_RESTORE only); a hoisted vi.fn keeps the
 * last test's calls and implementation. A count such as "no stock read for B yet" then counts the test before's
 * reads (use-store-data-business-switch.test.tsx failed so), and a `toHaveBeenCalled` can pass on a call another test
 * made.
 *
 * vitest 4's `vi.resetAllMocks()` clears every registered mock and puts back a vi.fn(impl)'s own implementation
 * (`resetToMockImplementation`), so `vi.restoreAllMocks(); vi.resetAllMocks();` is what vitest 2's call did.
 *
 *   VR-01  every vi.restoreAllMocks() in apps/web's tests is followed by vi.resetAllMocks()
 *   VR-02  that pair does what vitest 2's vi.restoreAllMocks() did, on this vitest
 *   VR-03  no .each title uses "%%": vitest 4 formats a title token by token and its "%%" takes the next value
 *          ("75% 0.62 ... (USD undefined)"), where vitest 2 printed "%"; a lone "%" before a space is "%" in both
 *   VR-04  jsdom's own errors ("Error: Not implemented: window.alert") reach the test's console.error, once, as
 *          under vitest 2: vitest 4's test console is not the console jsdom's default virtual console writes to, so
 *          they went to the worker's stderr, where no console.error spy (or P297's recorder) sees them
 */
import { describe, it, expect, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(__dirname, "..", "..", "..");

function testFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) testFiles(path, out);
    else if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(name) || name === "vitest.setup.ts") out.push(path);
  }
  return out;
}

describe("P400: vi.restoreAllMocks() under vitest 4", () => {
  it("VR-01 RED-BEFORE: every vi.restoreAllMocks() in apps/web's tests is followed by vi.resetAllMocks()", () => {
    const files = [...testFiles(join(WEB, "src")), join(WEB, "vitest.setup.ts")];
    expect(files.length, "the census reads the web's tests").toBeGreaterThan(400);
    const calls: string[] = [];
    const alone: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      text.split("\n").forEach((line, i) => {
        // This file names the call in prose and in VR-02.
        if (file === __filename) return;
        for (const m of line.matchAll(/vi\.restoreAllMocks\(\)/g)) {
          const where = `${relative(WEB, file)}:${i + 1}`;
          calls.push(where);
          if (!/^;?\s*vi\.resetAllMocks\(\)/.test(line.slice((m.index ?? 0) + m[0].length))) alone.push(where);
        }
      });
    }
    expect(calls.length, "the census finds the calls").toBeGreaterThan(100);
    expect(alone, "vi.restoreAllMocks() without vi.resetAllMocks() after it, on the same line").toEqual([]);
  });

  it("VR-03 RED-BEFORE: no .each title in apps/web's tests uses \"%%\"", () => {
    const files = testFiles(join(WEB, "src")).filter((f) => f !== __filename);
    const titled: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      // An .each table, then its title: the first string literal after the table's closing "])(" or "`(".
      for (const m of text.matchAll(/\.each\b[\s\S]*?(?:\]\)|`)\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
        if (m[2].includes("%%")) titled.push(`${relative(WEB, file)}: ${m[2]}`);
      }
    }
    expect(titled).toEqual([]);
  });

  it("VR-04 RED-BEFORE: jsdom's own errors reach the test's console.error, once", () => {
    const seen: unknown[][] = [];
    const before = console.error;
    console.error = (...args: unknown[]) => { seen.push(args); };
    try {
      // window.alert: nothing stubs it (P297's setup stubs window.scrollTo).
      window.alert("VR-04");
    } finally {
      console.error = before;
    }
    expect(seen.map((a) => String(a[0]).split("\n")[0])).toEqual(["Error: Not implemented: window.alert"]);
  });

  it("VR-02: restoreAllMocks then resetAllMocks clears calls, puts back a vi.fn's own implementation and restores spies", () => {
    const made = vi.fn((n: number) => n + 1);
    const bare = vi.fn();
    const target = { read: (s: string) => `real ${s}` };
    const spy = vi.spyOn(target, "read").mockImplementation(() => "spied");
    made.mockImplementation(() => 0);
    bare.mockReturnValue("later");
    made(1);
    bare();
    expect(target.read("x")).toBe("spied");

    vi.restoreAllMocks();
    // vitest 4 alone: the calls and the later implementations are still there.
    expect(made.mock.calls.length, "vitest 4's restoreAllMocks keeps a vi.fn's calls").toBe(1);
    expect(made(1), "and its later implementation").toBe(0);
    made.mockClear();
    vi.resetAllMocks();

    expect(made.mock.calls).toEqual([]);
    expect(bare.mock.calls).toEqual([]);
    expect(made(1), "a vi.fn(impl) is back to its own implementation").toBe(2);
    expect(bare(), "a later return value is dropped").toBeUndefined();
    expect(target.read("x"), "the spied method is the original again").toBe("real x");
    expect(vi.isMockFunction(target.read)).toBe(false);
    expect(spy.mock.calls).toEqual([]);
  });
});
