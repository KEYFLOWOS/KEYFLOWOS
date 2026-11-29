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
const atLeast = (v: string, min: string) => {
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
