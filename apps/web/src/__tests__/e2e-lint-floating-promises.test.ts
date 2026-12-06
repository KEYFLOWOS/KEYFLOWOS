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
    // Six at this packet: five bounded waits (an expect given up to N seconds, then the checks after it judge the
    // screen) and the watch's tracked response handler. Shrink-only: a new one needs this ceiling raised in review.
    const CEILING = 6;
    const rules = /@typescript-eslint\/no-floating-promises|no-restricted-syntax/;
    const found: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "node_modules") walk(full);
        } else if (/\.(ts|tsx|mts)$/.test(entry.name)) {
          readFileSync(full, "utf8")
            .split("\n")
            .forEach((line, i) => {
              if (/eslint-disable|eslint\s+[a-z@-]+\/?[a-z-]*\s*:\s*(0|off|"off")/.test(line) && rules.test(line)) {
                found.push(`${path.relative(WEB, full)}:${i + 1}: ${line.trim()}`);
              }
            });
        }
      }
    };
    walk(path.join(WEB, "e2e"));
    for (const hit of found) {
      expect(hit, "only eslint-disable-next-line, never a file or block disable").toMatch(/eslint-disable-next-line /);
      expect(hit, "a reason after --").toMatch(/ -- \S.{20,}/);
    }
    expect(found.length, found.join("\n")).toBeLessThanOrEqual(CEILING);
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
