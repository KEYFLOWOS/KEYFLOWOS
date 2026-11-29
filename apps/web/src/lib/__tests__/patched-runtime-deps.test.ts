/**
 * P302 DEP-CRIT-WEB-RUNTIME (D-331, D-332): the web runtime carries no dependency with a critical advisory open.
 * Dependabot (2026-11-28): next (GHSA-vcvr-r3jv-pc5j, -p293-qw3h-jr36, -673q-mjm6-r5xr, -2xp9-vwfh-vxw4,
 * -2464-fhr4-w9xw; patched in 16.4.1), jspdf (GHSA-wfv2-pwc8-crg5, -f8cm-6447-x5h2; 4.2.1), @sentry/nextjs
 * (GHSA-mchm-gjx6-7h55; 10.75.2). Both what is installed and the lowest version each declared range allows must be at
 * or above the patched version (a range a fresh install could resolve below it would reopen the advisory).
 * next: 16.4.1 closed the critical advisories but carries seven moderate ones open up to 16.4.4 (GHSA-mfr8-8qww-v76h,
 * -vc7v-qv4w-wrv8, -7qx7-33qx-rqx2, -f3mh-rxg3-f5g2, -pc58-hwjq-p385, -rhh4-g77r-r9qj, -vvgp-ww4w-46vf; its own
 * `next build` refuses to finish on 16.4.1); 16.4.6 has none open (npm advisories, 2026-11-28).
 * R1 (review A, D-331): sanitize-html 2.17.3, a direct web dependency, had GHSA-rpr9-rxv7-x643 (critical) and five
 * moderate advisories open; 2.18.2 has none (npm advisories, 2026-11-29). next is pinned exactly (the patch below is
 * for one version), the patch is pinned as applied to both builds of use-action-queue.js, and the ESM build's patch
 * calls React.useState / React.useEffect (that file imports neither name: a bare call is a ReferenceError). A
 * prerelease compares below its release (16.4.6-canary.1 is not 16.4.6).
 * R2 (review A, MINOR): sanitize-html 2.18.2 declares postcss ^8.5.27, but the root pnpm override "postcss": "^8.5.10"
 * undercut it and resolved 8.5.13, which has GHSA-r28c-9q8g-f849 (high, <=8.5.17) and GHSA-fxqj-rqcc-2cmp (moderate,
 * <=8.5.22) open (npm advisories, 2026-11-29). The override, the postcss sanitize-html resolves and every postcss in
 * the lockfile must be at or above sanitize-html's floor and above both advisories' ranges. The CJS build of
 * use-action-queue.js is held to the same no-bare-hook rule as the ESM one. A declared range is read only when it is
 * one simple comparator (^, ~, =, >= or a bare version): "<3", "2.x", "*" or a compound range is refused, never read as
 * its first number.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const WEB = join(__dirname, "..", "..", "..");
const ROOT = join(WEB, "..", "..");
const PATCHED: Array<[string, string, string]> = [
  // [package, patched version, the package.json that declares it]
  ["next", "16.4.6", join(WEB, "package.json")],
  ["jspdf", "4.2.1", join(WEB, "package.json")],
  ["@sentry/nextjs", "10.75.2", join(ROOT, "package.json")],
  ["sanitize-html", "2.18.2", join(WEB, "package.json")],
];

/** major, minor, patch, and whether it is a prerelease (a "-" before any "+" build metadata). */
const parts = (v: string) => {
  const bare = v.replace(/^[^\d]*/, "").split("+")[0];
  const [core, ...pre] = bare.split("-");
  return { nums: core.split(".").slice(0, 3).map((n) => Number(n) || 0), prerelease: pre.length > 0 };
};
/** R2: one simple comparator (^, ~, =, >=, or none) and a full version; anything else is not read. */
const SIMPLE = /^(?:\^|~|=|>=)?\s*v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const atLeast = (v: string, min: string) => {
  if (!SIMPLE.test(v.trim())) return false;
  const [a, b] = [parts(v), parts(min)];
  for (let i = 0; i < 3; i++) if (a.nums[i] !== b.nums[i]) return a.nums[i] > b.nums[i];
  // R1: the same major.minor.patch: a prerelease is below its release
  return !a.prerelease || b.prerelease;
};
const declared = (pkgJson: string, name: string): string => {
  const pkg = JSON.parse(readFileSync(pkgJson, "utf8")) as Record<string, Record<string, string> | undefined>;
  return pkg.dependencies?.[name] ?? pkg.devDependencies?.[name] ?? "";
};
const installed = (pkgJson: string, name: string): string => {
  const req = createRequire(pkgJson);
  return (JSON.parse(readFileSync(req.resolve(`${name}/package.json`), "utf8")) as { version: string }).version;
};

describe("P302: no critical advisory open in the web runtime's dependencies", () => {
  for (const [name, patched, pkgJson] of PATCHED) {
    it(`${name}: the declared range starts at or above ${patched}`, () => {
      const range = declared(pkgJson, name);
      expect(range, `${name} is not declared where it was`).not.toBe("");
      expect(atLeast(range, patched), `${name} is declared as "${range}", which allows a version below ${patched}`).toBe(true);
    });
    it(`${name}: the installed version is at or above ${patched}`, () => {
      const version = installed(pkgJson, name);
      expect(atLeast(version, patched), `${name} ${version} is installed (below ${patched})`).toBe(true);
    });
  }
  it("the comparison itself: 16.2.4 < 16.4.1 <= 16.4.1 < 16.4.6 < 16.10.0", () => {
    expect(atLeast("16.2.4", "16.4.1")).toBe(false);
    expect(atLeast("^16.4.1", "16.4.1")).toBe(true);
    expect(atLeast("16.10.0", "16.4.1")).toBe(true);
    expect(atLeast("16.4.1", "16.4.6")).toBe(false);
    expect(atLeast("2.5.2", "4.2.1")).toBe(false);
  });
  it("R1: a prerelease is below its release (16.4.6-canary.1 < 16.4.6 <= 16.4.6+build)", () => {
    expect(atLeast("16.4.6-canary.1", "16.4.6")).toBe(false);
    expect(atLeast("^16.4.6-rc.0", "16.4.6")).toBe(false);
    expect(atLeast("16.4.6", "16.4.6-canary.1")).toBe(true);
    expect(atLeast("16.4.7-canary.0", "16.4.6")).toBe(true);
    expect(atLeast("16.4.6+build.5", "16.4.6")).toBe(true);
  });
  it("R2: only one simple comparator is read (\"<3\" is not 3.0.0; a wildcard or compound range is refused)", () => {
    for (const range of ["<3", "<3.0.0", ">2.18.2", "2.x", "2", "*", "", "latest", ">=2.18.2 <3", "2.18.2 || 1.0.0", "<=9.0.0", "2.18.2 - 3.0.0"]) {
      expect(atLeast(range, "2.0.0"), `"${range}" was read as a floor`).toBe(false);
    }
    for (const range of ["2.18.2", "^2.18.2", "~2.18.2", "=2.18.2", ">=2.18.2", ">= 2.18.2", "v2.18.2"]) {
      expect(atLeast(range, "2.18.2"), `"${range}"`).toBe(true);
    }
  });
});

describe("P302 R2: postcss is at or above sanitize-html's floor and outside every open advisory", () => {
  // [advisory, severity, the first version outside its range]
  const POSTCSS_ADVISORIES: Array<[string, string, string]> = [
    ["GHSA-r28c-9q8g-f849", "high", "8.5.18"],
    ["GHSA-fxqj-rqcc-2cmp", "moderate", "8.5.23"],
  ];
  const shDir = join(createRequire(join(WEB, "package.json")).resolve("sanitize-html/package.json"), "..");
  const shFloor = (JSON.parse(readFileSync(join(shDir, "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies.postcss;
  const rootPkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { pnpm?: { overrides?: Record<string, string> } };
  const clears = (v: string, what: string) => {
    expect(atLeast(v, shFloor.replace(/^[^\d]*/, "")), `${what} "${v}" is below sanitize-html's postcss floor ${shFloor}`).toBe(true);
    for (const [id, severity, fixed] of POSTCSS_ADVISORIES) expect(atLeast(v, fixed), `${what} "${v}" is inside ${id} (${severity}, fixed in ${fixed})`).toBe(true);
  };
  it("sanitize-html declares a postcss floor (a simple range)", () => {
    expect(SIMPLE.test(shFloor), `sanitize-html declares postcss "${shFloor}"`).toBe(true);
  });
  it("the root pnpm override for postcss does not undercut it", () => {
    const override = rootPkg.pnpm?.overrides?.postcss;
    expect(override, "the postcss override is gone: re-check what resolves").toBeTruthy();
    clears(override!, "the override");
  });
  it("the postcss sanitize-html resolves is at or above its floor and outside every advisory", () => {
    clears(installed(join(shDir, "package.json"), "postcss"), "the installed postcss");
  });
  it("every postcss in the lockfile is outside every advisory (the Next and Tailwind builds included)", () => {
    const lock = readFileSync(join(ROOT, "pnpm-lock.yaml"), "utf8");
    const versions = [...new Set([...lock.matchAll(/^ {2}postcss@(\d+\.\d+\.\d+[^:'\s]*):/gm)].map((m) => m[1]))];
    expect(versions.length, "no postcss in the lockfile: the reader is broken").toBeGreaterThan(0);
    for (const v of versions) clears(v, "the lockfile's postcss");
  });
  it("the check itself: 8.5.13 and 8.5.22 fail, 8.5.23 and above pass", () => {
    const passes = (v: string) => POSTCSS_ADVISORIES.every(([, , fixed]) => atLeast(v, fixed));
    expect(passes("8.5.13")).toBe(false);
    expect(passes("8.5.17")).toBe(false);
    expect(passes("8.5.22")).toBe(false);
    expect(passes("8.5.23")).toBe(true);
    expect(passes("^8.5.10")).toBe(false);
  });
});

describe("P302 R1: next is pinned to the version its patch is for, and the patch is applied", () => {
  const rootPkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { pnpm?: { patchedDependencies?: Record<string, string> } };
  const nextDir = join(createRequire(join(WEB, "package.json")).resolve("next/package.json"), "..");
  const queue = (build: "cjs" | "esm") =>
    readFileSync(join(nextDir, "dist", ...(build === "esm" ? ["esm"] : []), "client", "components", "use-action-queue.js"), "utf8");
  it("apps/web declares next as exactly 16.4.6 (no range)", () => {
    expect(declared(join(WEB, "package.json"), "next")).toBe("16.4.6");
  });
  it("the patchedDependencies key names the installed next, and its patch file exists", () => {
    const keys = Object.keys(rootPkg.pnpm?.patchedDependencies ?? {}).filter((k) => k.startsWith("next@"));
    expect(keys).toEqual([`next@${installed(join(WEB, "package.json"), "next")}`]);
    expect(() => readFileSync(join(ROOT, rootPkg.pnpm!.patchedDependencies![keys[0]]), "utf8")).not.toThrow();
  });
  it("the installed use-action-queue.js, both builds, carries the patch (useUnwrapState, and no use(thenable))", () => {
    for (const build of ["cjs", "esm"] as const) {
      const src = queue(build);
      expect(src, `${build}: the patch is not applied`).toMatch(/function useUnwrapState\(/);
      expect(src, `${build}: the hook still reads the thenable with use()`).not.toMatch(/\buse\)\(stateWithDebugInfo\)|\buse\(stateWithDebugInfo\)/);
    }
  });
  it("the ESM build's patch calls React.useState and React.useEffect, never a bare useState( or useEffect( it does not import", () => {
    const src = queue("esm");
    const imported = /import React, \{([^}]*)\} from 'react';/.exec(src)?.[1].split(",").map((n) => n.trim()) ?? [];
    expect(imported, "the ESM file's react import changed").toEqual(["use", "useMemo", "useOptimistic"]);
    expect(src.match(/(?<![.\w])use(?:State|Effect)\(/g), "a bare call of a hook the file does not import").toBeNull();
    expect(src).toMatch(/React\.useState\(_state\)/);
    expect(src).toMatch(/React\.useEffect\(/);
  });
  it("R2: the CJS build's patch calls _react.default.useState and .useEffect, never a bare useState( or useEffect(", () => {
    const src = queue("cjs");
    expect(src, "the CJS file's react require changed").toMatch(/const _react = \/\*#__PURE__\*\/ _interop_require_wildcard\._\(require\("react"\)\);/);
    expect(src.match(/(?<![.\w])use(?:State|Effect)\(/g), "a bare call of a hook the file does not define").toBeNull();
    expect(src).toMatch(/_react\.default\.useState\(_state\)/);
    expect(src).toMatch(/_react\.default\.useEffect\(/);
  });
});

describe("P302 R1: the docs name the installed next", () => {
  for (const file of ["Dockerfile", "architecture/system-overview.md"]) {
    it(`${file} says the installed next version, not the old 16.2.4`, () => {
      const text = readFileSync(join(ROOT, file), "utf8");
      const version = installed(join(WEB, "package.json"), "next");
      expect(text).toContain(version);
      expect(text).not.toContain("16.2.4");
    });
  }
});
