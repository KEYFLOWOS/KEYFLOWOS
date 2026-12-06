// FU-E2E-LINT-FLOATING-PROMISES. The settle-readiness regex guard
// (journey-specs-settle-readiness.test.ts) can only see the waits it pins.
// It cannot see an un-awaited wait reached through an alias of `expect`
// or through a named async arrow. The e2e ESLint block therefore runs typed
// `@typescript-eslint/no-floating-promises` (with `void` not accepted as a
// discard), plus `no-restricted-syntax` selectors for an `expect` with no
// matcher, a matcher named but not called, and an `expect` whose failure is
// swallowed by `.catch` or `.then`.
//
// Each fixture under e2e/__lint-fixtures__ marks the lines that must be
// reported with `// lint: <rule>`. This test holds the reported set and the
// marked set equal, so a rule that is dropped, weakened or widened turns it red.
import { readFileSync } from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const WEB = path.resolve(__dirname, "..", "..");
const FIXTURES = path.join(WEB, "e2e", "__lint-fixtures__");
const FILES = ["floating.fixture.ts", "restricted.fixture.ts"].map((f) => path.join(FIXTURES, f));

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
    const eslint = new ESLint({ cwd: WEB, ignore: false });
    const results = await eslint.lintFiles(FILES);
    expect(results).toHaveLength(FILES.length);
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
  });

  it("applies the rules to journey specs and helpers, and the normal lint run skips the fixtures", { timeout: 120_000 }, async () => {
    const eslint = new ESLint({ cwd: WEB });
    for (const file of ["e2e/journeys/journey-helpers.ts", "e2e/journeys/c-customer.spec.ts", "e2e/business-genesis-legal.spec.ts"]) {
      const config = await eslint.calculateConfigForFile(path.join(WEB, file));
      expect(config.rules["@typescript-eslint/no-floating-promises"], file).toEqual([2, expect.objectContaining({ ignoreVoid: false })]);
      expect(config.rules["no-restricted-syntax"]?.[0], file).toBe(2);
    }
    expect(await eslint.isPathIgnored(FILES[0])).toBe(true);
    expect(await eslint.isPathIgnored(FILES[1])).toBe(true);
  });
});
