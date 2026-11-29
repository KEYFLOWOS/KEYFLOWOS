/**
 * P400 (P378b) FU-WEB-DEP-ADVISORIES-DEV (D-331): the web's test and lint tools carry no critical or high advisory,
 * and no moderate one where the fix stays in range. Ranges from npm's bulk advisory endpoint (`pnpm audit`,
 * 2026-11-29). The same checks as patched-web-advisories.test.ts (P378a): the declared range, the version apps/web
 * loads, and every version of the line in pnpm-lock.yaml.
 *
 *   vitest 2.1.9   GHSA-5xrq-8626-4rwp (critical, fixed 3.2.6), GHSA-82fw-gwwq-j7x9 (moderate, fixed 4.1.11); its
 *                  tinypool 1.1.1 (GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr, critical) and @vitest/mocker 2.1.9
 *                  (2 moderate) go with it: vitest 4 has no tinypool
 *   vite 5.4.21    GHSA-587h-7wmj-h5pm (high, fixed 6.4.4) and 7 moderate or low, fixed by 6.4.4; its esbuild 0.21.5
 *                  (GHSA-67mh-4wv8-2f99, moderate, fixed 0.25.0)
 *   flatted, js-yaml, @humanfs/node (via eslint 9), form-data (via jsdom 24), brace-expansion 5 (via typescript-eslint)
 *
 * Not here: minimatch 9 and 10 via typescript-eslint (GHSA-g3hv-75wg-m249, moderate) are fixed only in 11.0.1, outside
 * every parent's range (a board row). The server's, api's and db's own vitest 2.1.9 is theirs (their lane).
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";

const WEB = join(__dirname, "..", "..", "..");
const ROOT = join(WEB, "..", "..");

const parts = (v: string) => {
  const bare = v.replace(/^[^\d]*/, "").split("+")[0];
  const [core, ...pre] = bare.split("-");
  return { nums: core.split(".").slice(0, 3).map((n) => Number(n) || 0), prerelease: pre.length > 0 };
};
const SIMPLE = /^(?:\^|~|=|>=)?\s*v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const atLeast = (v: string, min: string) => {
  if (!SIMPLE.test(v.trim())) return false;
  const [a, b] = [parts(v), parts(min)];
  for (let i = 0; i < 3; i++) if (a.nums[i] !== b.nums[i]) return a.nums[i] > b.nums[i];
  return !a.prerelease || b.prerelease;
};
const lock = readFileSync(join(ROOT, "pnpm-lock.yaml"), "utf8");
const lockVersions = (pkg: string) => {
  const escaped = pkg.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return [...new Set([...lock.matchAll(new RegExp(String.raw`^ {2}'?${escaped}@(\d+\.\d+\.\d+[^:'\s(]*)'?:`, "gm"))].map((m) => m[1]))];
};
const webPkg = JSON.parse(readFileSync(join(WEB, "package.json"), "utf8")) as { devDependencies?: Record<string, string> };
const overrides = (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { pnpm?: { overrides?: Record<string, string> } }).pnpm?.overrides ?? {};
const pkgDirFrom = (fromDir: string, name: string): string => {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name, "package.json");
    if (existsSync(candidate)) return dirname(realpathSync(candidate));
    if (dirname(dir) === dir) throw new Error(`${name} is not installed where ${fromDir} would load it`);
  }
};
const dirVia = (chain: string[]) => chain.reduce((from, name) => pkgDirFrom(from, name), WEB);
const versionVia = (chain: string[]) => (JSON.parse(readFileSync(join(dirVia(chain), "package.json"), "utf8")) as { version: string }).version;
const depsOf = (chain: string[]) => {
  const pkg = JSON.parse(readFileSync(join(dirVia(chain), "package.json"), "utf8")) as { dependencies?: Record<string, string> };
  return pkg.dependencies ?? {};
};

describe("P400: the web's test runner is outside every advisory", () => {
  it("apps/web declares vitest at or above 4.1.12 (the critical's fix is 3.2.6, the moderate's 4.1.11)", () => {
    expect(atLeast(webPkg.devDependencies?.vitest ?? "", "4.1.12"), `vitest "${webPkg.devDependencies?.vitest}"`).toBe(true);
  });
  it("the vitest apps/web loads is at or above 4.1.12, and has no tinypool (2 critical in 1.1.1)", () => {
    expect(atLeast(versionVia(["vitest"]), "4.1.12"), `vitest ${versionVia(["vitest"])}`).toBe(true);
    expect(depsOf(["vitest"]), "vitest's own dependencies").not.toHaveProperty("tinypool");
  });
  it("the vite apps/web's vitest and @vitejs/plugin-react load is at or above 6.4.4, and one copy", () => {
    const viaVitest = versionVia(["vitest", "vite"]);
    const viaPlugin = versionVia(["@vitejs/plugin-react", "vite"]);
    expect(atLeast(viaVitest, "6.4.4"), `vitest > vite ${viaVitest}`).toBe(true);
    expect(viaPlugin, "the plugin's vite is vitest's").toBe(viaVitest);
  });
  it("the esbuild that vite uses is at or above 0.25.0", () => {
    expect(atLeast(versionVia(["vitest", "vite", "esbuild"]), "0.25.0")).toBe(true);
  });
  it("@vitest/mocker as loaded is at or above 4.1.12", () => {
    expect(atLeast(versionVia(["vitest", "@vitest/mocker"]), "4.1.12")).toBe(true);
  });
});

describe("P400: the web's lint and test helpers are outside every advisory fixed in range", () => {
  // [package, major, first fixed version, root override key]
  const LINES: Array<[string, number, string, string]> = [
    ["flatted", 3, "3.4.2", "flatted@<3.4.2"],
    ["js-yaml", 4, "4.3.2", "js-yaml@>=4.0.0 <4.3.2"],
    ["@humanfs/node", 0, "0.16.8", "@humanfs/node@<0.16.8"],
    ["form-data", 4, "4.0.6", "form-data@>=4.0.0 <4.0.6"],
    ["brace-expansion", 5, "5.0.12", "brace-expansion@>=5.0.0 <5.0.12"],
  ];
  for (const [pkg, major, fixed, key] of LINES) {
    it(`${pkg}@${major}: the root override "${key}" floors it at ${fixed}, and every ${major}.x in the lockfile is at or above`, () => {
      const floor = overrides[key];
      expect(floor, `no root override "${key}"`).toBeTruthy();
      expect(atLeast(floor!, fixed), `"${key}": "${floor}"`).toBe(true);
      expect(parts(floor!).nums[0]).toBe(major);
      const versions = lockVersions(pkg).filter((v) => parts(v).nums[0] === major);
      expect(versions.length, `no ${pkg}@${major} in the lockfile`).toBeGreaterThan(0);
      expect(versions.filter((v) => !atLeast(v, fixed)), `${pkg}@${major} below ${fixed}`).toEqual([]);
    });
  }
  // vite and esbuild are checked where apps/web loads them (above): the server's, api's and db's vitest 2.1.9 still
  // installs vite 5.4.21 for them, which is their lane's.
});
