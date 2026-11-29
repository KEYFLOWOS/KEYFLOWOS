/**
 * P297: the console.error check (src/test/console-errors.ts, installed by vitest.setup.ts) works, and no test file
 * steps around it by spying on or replacing console.error (a spy's mockImplementation would swallow the calls before
 * the recorder sees them).
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { allowConsoleError, consoleErrors, consoleErrorProblems, resetConsoleErrors, CONSOLE_CHECK_PENDING, CONSOLE_CHECK_LAUNCH_EXCEPTIONS } from "../console-errors";

const SRC = join(__dirname, "..", "..");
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
function testFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : testFiles(path);
    return /\.(test|spec)\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("P297: the console.error check", () => {
  it("records each call, formatted as printed", () => {
    allowConsoleError(/^recorded 42 times$/);
    console.error("recorded %d times", 42);
    expect(consoleErrors()).toEqual(["recorded 42 times"]);
  });
  it("finds an undeclared call, and an allowance that matched nothing (then the test's own state is cleared)", () => {
    console.error("not declared");
    allowConsoleError(/never said/);
    expect(consoleErrorProblems()).toEqual({ undeclared: ["not declared"], unused: ["/never said/"] });
    // this test made both on purpose: clear them so the check after it passes
    resetConsoleErrors();
  });
  it("no test file spies on or replaces console.error", () => {
    const offenders = testFiles(SRC)
      .filter((f) => !f.endsWith(join("test", "__tests__", "console-errors.test.ts")))
      .filter((f) => /spyOn\(\s*console\s*,\s*["']error["']\s*\)|console\.error\s*=(?!=)/.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f));
    expect(offenders.filter((f) => !EVIDENCE_NOT_EDITED.includes(f)), "use allowConsoleError (src/test/console-errors.ts) instead").toEqual([]);
    // the exemptions are exactly the evidence files that still do (one converted under a ruling leaves the list)
    expect(offenders.filter((f) => EVIDENCE_NOT_EDITED.includes(f)).sort()).toEqual([...EVIDENCE_NOT_EDITED].sort());
  });
});

describe("P297: the files the check does not cover yet (CONSOLE_CHECK_PENDING)", () => {
  const listed = Object.keys(CONSOLE_CHECK_PENDING);
  it("every entry is a test file that exists, and names what clears it (a P297 act() batch, P358, or the evidence ruling)", () => {
    for (const f of listed) {
      expect(() => statSync(join(SRC, f)), `${f} is not a file`).not.toThrow();
      expect(CONSOLE_CHECK_PENDING[f], f).toMatch(/^(P297 act\(\) batch [1-4]|P358 FU-SCREENS-SURVIVE-UNEXPECTED-DATA: |evidence: )/);
    }
  });
  it("the list is exactly the files that remain (one added fails here; a batch that lands removes its own)", () => {
    const batches = listed.filter((f) => CONSOLE_CHECK_PENDING[f].startsWith("P297 act() batch")).length;
    // shrinks with each batch's commit, to 0 (batch 1: 55 to 40; batch 2: 40 to 25)
    expect(batches).toBe(25);
    expect(listed.length).toBe(25 + CONSOLE_CHECK_LAUNCH_EXCEPTIONS.length);
    for (const f of CONSOLE_CHECK_LAUNCH_EXCEPTIONS) expect(listed, f).toContain(f);
  });
  it("the evidence entries are the evidence files that still silence console.error, and nothing else", () => {
    expect(listed.filter((f) => CONSOLE_CHECK_PENDING[f].startsWith("evidence: ")).sort()).toEqual([...EVIDENCE_NOT_EDITED].sort());
  });
  // The launch gate (orchestrator ruling): before launch the list holds only the named exceptions. It runs where the
  // launch gate sets KF_LAUNCH_GATE=1, and fails today by design, while P297's act() batches are still listed.
  it.runIf(process.env.KF_LAUNCH_GATE === "1")("launch gate: the list holds only the evidence files and newly-reachable-screens-mount (P358)", () => {
    expect(listed.filter((f) => !CONSOLE_CHECK_LAUNCH_EXCEPTIONS.includes(f))).toEqual([]);
  });
});
