// FU-E2E-LINT-FLOATING-PROMISES. The settle-readiness regex guard
// (journey-specs-settle-readiness.test.ts) can only see the waits it pins.
// It cannot see an un-awaited wait reached through an alias of `expect`
// or through a named async arrow. The e2e ESLint block therefore runs typed
// `@typescript-eslint/no-floating-promises` (with `void` not accepted as a
// discard), plus `no-restricted-syntax` selectors for an `expect` with no
// matcher, a matcher named but not called, and an `expect` whose failure is
// swallowed by `.catch` or `.then`.
//
// Each fixture under src/__tests__/fixtures/e2e-lint marks the lines that must
// be reported with `// lint: <rule>`. They are kept as .ts.txt, out of lint and
// tsc, and copied under e2e/ only for the run: the e2e block, and its typed
// project, apply there, and P296 forbids ignoring any e2e path. This test holds
// the reported set and the marked set equal, so a rule that is dropped,
// weakened or widened turns it red.
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const WEB = path.resolve(__dirname, "..", "..");
const FIXTURES = path.join(__dirname, "fixtures", "e2e-lint");
const NAMES = ["floating.fixture.ts", "restricted.fixture.ts"];
// Line-scoped exceptions to these rules under e2e/: five at this packet, all bounded waits (an expect given up to
// N seconds, then the checks after it judge the screen). Shrink-only, measured by scripts/os/ledger-sizes.mjs
// (lint.e2e_rule_exceptions): a new one needs this ceiling raised in review.
const E2E_LINT_EXCEPTIONS_CEILING = 5;

function marked(file: string): string[] {
  return readFileSync(file, "utf8")
    .split("\n")
    .flatMap((line, i) => {
      const m = /\/\/ lint: (\S+)\s*$/.exec(line);
      return m ? [`${i + 1} ${m[1]}`] : [];
    });
}

describe("e2e lint: floating promises and empty or swallowed expects", () => {
  it("reports exactly the marked lines of each fixture", { timeout: 120_000 }, async () => {
    const dir = mkdtempSync(path.join(WEB, "e2e", "lint-probe-"));
    try {
      const files = NAMES.map((name) => {
        const to = path.join(dir, name);
        copyFileSync(path.join(FIXTURES, `${name}.txt`), to);
        return to;
      });
      const eslint = new ESLint({ cwd: WEB });
      const results = await eslint.lintFiles(files);
      expect(results).toHaveLength(NAMES.length);
      for (const result of results) {
        const fatal = result.messages.filter((m) => m.fatal || !m.ruleId);
        expect(fatal, `${path.basename(result.filePath)} parses`).toEqual([]);
        const reported = [...new Set(result.messages.map((m) => `${m.line} ${m.ruleId}`))].sort();
        const want = marked(result.filePath).sort();
        expect(want.length, `${path.basename(result.filePath)} marks lines`).toBeGreaterThan(5);
        expect(reported, path.basename(result.filePath)).toEqual(want);
        expect(
          result.messages.filter((m) => m.severity !== 2),
          `${path.basename(result.filePath)}: every finding is an error`,
        ).toEqual([]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the e2e exceptions to these rules few, line-scoped and explained", () => {
    const rules = /@typescript-eslint\/no-floating-promises|no-restricted-syntax/;
    // Any ESLint directive at all: a disable or enable in any form, or an inline config comment (`/* eslint … */`).
    const directive = /eslint-(?:disable|enable)|\/\*\s*eslint\s/;
    // The one form allowed: a next-line disable that names its rules and gives a reason.
    const allowed = /^\s*\/\/\s*eslint-disable-next-line\s+(?!--)[@\w/-]+(?:\s*,\s*[@\w/-]+)*\s+--\s+\S.{20,}$/;
    const directives: string[] = [];
    const sources: string[] = [];
    const scanFile = (full: string): void => {
      sources.push(path.relative(WEB, full));
      const text = readFileSync(full, "utf8");
      // ESLint trims a block comment before reading it, so `/*` or `/* eslint` may end its line: a block comment
      // that opens with `eslint` anywhere in the file is an inline config or a block disable, never allowed.
      if (/\/\*\s*eslint/.test(text)) directives.push(`${path.relative(WEB, full)}:0: block-comment eslint directive`);
      text
        .split("\n")
        .forEach((line, i) => {
          if (directive.test(line)) directives.push(`${path.relative(WEB, full)}:${i + 1}: ${line.trim()}`);
        });
    };
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "node_modules") walk(full);
          continue;
        }
        if (!/\.[cm]?[jt]sx?$/.test(entry.name)) continue;
        scanFile(full);
      }
    };
    walk(path.join(WEB, "e2e"));
    // FU-E2E-LINT-GAPS: include playwright.config.ts in the exceptions ratchet scan.
    scanFile(path.join(WEB, "playwright.config.ts"));
    expect(sources, "playwright.config.ts is scanned by the exceptions ratchet").toContain("playwright.config.ts");
    // The e2e block and its typed project cover .ts files only: any other script under e2e/ would escape both.
    expect(sources.filter((f) => !/\.ts$/.test(f) || /\.d\.ts$/.test(f)), "e2e/ and playwright.config.ts hold .ts sources only").toEqual([]);
    for (const hit of directives) {
      expect(hit.replace(/^[^:]+:\d+: /, ""), `${hit}: only a named, explained eslint-disable-next-line`).toMatch(allowed);
    }
    const exceptions = directives.filter((hit) => rules.test(hit));
    expect(exceptions.length, exceptions.join("\n")).toBeLessThanOrEqual(E2E_LINT_EXCEPTIONS_CEILING);
  });

  it("applies the rules to journey specs and helpers", { timeout: 120_000 }, async () => {
    const eslint = new ESLint({ cwd: WEB });
    for (const file of ["e2e/journeys/journey-helpers.ts", "e2e/journeys/c-customer.spec.ts", "e2e/business-genesis-legal.spec.ts"]) {
      const config = await eslint.calculateConfigForFile(path.join(WEB, file));
      expect(config.rules["@typescript-eslint/no-floating-promises"], file).toEqual([2, expect.objectContaining({ ignoreVoid: false })]);
      expect(config.rules["no-restricted-syntax"]?.[0], file).toBe(2);
    }
  });
});
