/**
 * P378a FU-WEB-DEP-ADVISORIES-REMAINING (D-331; P302 R2 review B F1): the web runtime's transitive dependencies carry
 * no high advisory, and no moderate one where the fix stays inside the parent's declared range. Ranges from npm's bulk
 * advisory endpoint (`pnpm audit`, 2026-11-29; package names and versions only).
 *
 * For each package and major line the web reaches:
 *   - the root pnpm override that holds it has a floor at or above the first fixed version (so a fresh install cannot
 *     resolve below it);
 *   - every version of that line in pnpm-lock.yaml is at or above it (the server's copies included where they share
 *     the line; a line only the server reaches is not this packet's, P303);
 *   - the version the web's own parent resolves is at or above it.
 *
 * Not in this packet, each with its reason (the RETURN and the board rows say where it goes):
 *   - zod (GHSA-mrhx-c7xc-m3w5, high): every 3.x is in range (<4.6.6); the fix is the zod 4 migration.
 *   - @tiptap/core (GHSA-cp6q-959q-f8rh, moderate): fixed only in 3.30.4, the tiptap 3 migration.
 *   - uuid 9 via exceljs (GHSA-w5hq-g745-h8pq, moderate): fixed only in 11.1.1, outside exceljs's ^9.
 *   - sharp, nanoid 3 via next's postcss: P302 (next 16.4.6 declares sharp ^0.35.5; postcss ^8.5.34). nanoid 3 is
 *     pinned here as well, since postcss's ^3.3.11 alone allows 3.3.11.
 *   - dev and test tools (vitest, tinypool, vite, flatted, js-yaml, form-data): P378b.
 *   - sanitize-html, @sentry/nextjs, jspdf, next and postcss: P302 (merged in M55a; its patched-runtime-deps.test.ts).
 *   - R1, after main's M55a: the @opentelemetry/* moderates via the root's @sentry/node (P404); the express and
 *     socket.io chain via the root's @sentry/nestjs (the server's, P303); glob 13 via @sentry/bundler-plugin-core and
 *     minimatch 10 via @fastify/otel, fixed only in a major outside their parents' ranges (board rows).
 *   - R1 (review A): brace-expansion 5 is not only a dev tool's: the web's server runtime reaches it through the root's
 *     @sentry/nextjs > @sentry/node > @fastify/otel > minimatch 10; and fast-uri 3 at build time through
 *     @sentry/nextjs > @sentry/webpack-plugin > webpack > schema-utils > ajv 8. Both are fixed in their parents' ranges.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";

const WEB = join(__dirname, "..", "..", "..");
const ROOT = join(WEB, "..", "..");

type Line = {
  pkg: string;
  /** The major line (the first number of every version it covers). */
  major: number;
  /** The first version outside every advisory listed. */
  fixed: string;
  advisories: string[];
  /** The override key in the root package.json that holds this line. */
  override: string;
};

const LINES: Line[] = [
  { pkg: "prosemirror-view", major: 1, fixed: "1.42.3", advisories: ["GHSA-c8x8-7fp4-3x9w (high, XSS on paste)"], override: "prosemirror-view@<1.42.3" },
  { pkg: "markdown-it", major: 14, fixed: "14.3.3", advisories: ["GHSA-r7fv-28h4-cvq7 (high)", "GHSA-gfr2-rv44-r23c (high)", "GHSA-253c-mchw-3w2r", "GHSA-6v5v-wf23-fmfq", "GHSA-vfgh-jcmw-g37q"], override: "markdown-it@>=14.0.0 <14.3.3" },
  { pkg: "linkify-it", major: 5, fixed: "5.0.2", advisories: ["GHSA-22p9-wv53-3rq4 (high)", "GHSA-v245-v573-v5vm (high)"], override: "linkify-it@<5.0.2" },
  { pkg: "lodash", major: 4, fixed: "4.18.1", advisories: ["GHSA-r5fr-rjxr-66jc (high)", "GHSA-f23m-r3pf-42rh"], override: "lodash@<4.18.1" },
  { pkg: "undici", major: 6, fixed: "6.29.1", advisories: ["GHSA-rfgv-xxqx-mfg5", "GHSA-xjj6-f33q-929c", "GHSA-2m5v-pch6-74hx", "GHSA-qrxm-fqhp-jwvm", "GHSA-vxpw-j846-p89q (all high)", "7 moderate, 3 low"], override: "undici" },
  { pkg: "tmp", major: 0, fixed: "0.2.6", advisories: ["GHSA-ph9p-34f9-6g65 (high)"], override: "tmp@<0.2.6" },
  { pkg: "brace-expansion", major: 1, fixed: "1.1.21", advisories: ["GHSA-3jxr-9vmj-r5cp", "GHSA-mh99-v99m-4gvg", "GHSA-rgw5-rvv9-x895", "GHSA-qhr7-859c-m2p7", "GHSA-6j4f-fj2g-mc7p (all high)", "GHSA-q2hr-2g5m-vwhr"], override: "brace-expansion@<1.1.21" },
  { pkg: "fflate", major: 0, fixed: "0.8.3", advisories: ["GHSA-px8p-9vwx-vf98 (moderate)"], override: "fflate@<0.8.3" },
  { pkg: "baseline-browser-mapping", major: 2, fixed: "2.11.0", advisories: ["GHSA-w5vr-8v7q-w6rv (moderate)"], override: "baseline-browser-mapping" },
  { pkg: "@babel/core", major: 7, fixed: "7.29.6", advisories: ["GHSA-4x5r-pxfx-6jf8 (low)"], override: "@babel/core@>=7.0.0 <7.29.6" },
  { pkg: "brace-expansion", major: 5, fixed: "5.0.12", advisories: ["GHSA-3jxr-9vmj-r5cp", "GHSA-mh99-v99m-4gvg", "GHSA-rgw5-rvv9-x895", "GHSA-6j4f-fj2g-mc7p", "GHSA-qhr7-859c-m2p7 (all high)", "GHSA-jxxr-4gwj-5jf2", "GHSA-q2hr-2g5m-vwhr"], override: "brace-expansion@>=5.0.0 <5.0.12" },
  { pkg: "fast-uri", major: 3, fixed: "3.1.9", advisories: ["GHSA-q3j6-qgpj-74h6", "GHSA-v39h-62p7-jpjc", "GHSA-4c8g-83qw-93j6", "GHSA-v2hh-gcrm-f6hx", "GHSA-7p8r-x3mc-p8w7", "GHSA-f65p-4m7j-42xc", "GHSA-jqff-g426-hqxp", "GHSA-qw65-cvwx-89v3 (all high)", "GHSA-hrr3-gc8f-f4qj", "GHSA-w74x-v6f9-j3xg", "2 low"], override: "fast-uri@<3.1.9" },
  { pkg: "brace-expansion", major: 2, fixed: "2.1.7", advisories: ["the same five highs", "GHSA-q2hr-2g5m-vwhr"], override: "brace-expansion@>=2.0.0 <2.1.7" },
  { pkg: "source-map-js", major: 1, fixed: "1.2.2", advisories: ["GHSA-68fv-2mgg-jv7q (high)"], override: "source-map-js@<1.2.2" },
  { pkg: "browserslist", major: 4, fixed: "4.28.7", advisories: ["GHSA-c83g-rgw3-j3cx (high)", "GHSA-73wf-gq98-2v4g (high)"], override: "browserslist@<4.28.7" },
  { pkg: "nanoid", major: 3, fixed: "3.3.18", advisories: ["GHSA-xwg4-73v4-xw9w", "GHSA-28wg-ghj8-5hjv", "GHSA-2v37-7h3g-55p8 (all high)"], override: "nanoid@<3.3.18" },
  { pkg: "dompurify", major: 3, fixed: "3.4.17", advisories: ["6 moderate", "7 low"], override: "dompurify" },
  { pkg: "postcss-selector-parser", major: 6, fixed: "6.1.5", advisories: ["GHSA-rj75-hqrm-r3gf", "GHSA-w9m9-85wc-3x92"], override: "postcss-selector-parser@>=6.0.0 <6.1.5" },
];

/** major, minor, patch, and whether it is a prerelease. */
const parts = (v: string) => {
  const bare = v.replace(/^[^\d]*/, "").split("+")[0];
  const [core, ...pre] = bare.split("-");
  return { nums: core.split(".").slice(0, 3).map((n) => Number(n) || 0), prerelease: pre.length > 0 };
};
/** One simple comparator (^, ~, =, >=, or none) and a full version; anything else is not read (P302 R2). */
const SIMPLE = /^(?:\^|~|=|>=)?\s*v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const atLeast = (v: string, min: string) => {
  if (!SIMPLE.test(v.trim())) return false;
  const [a, b] = [parts(v), parts(min)];
  for (let i = 0; i < 3; i++) if (a.nums[i] !== b.nums[i]) return a.nums[i] > b.nums[i];
  return !a.prerelease || b.prerelease;
};

const lock = readFileSync(join(ROOT, "pnpm-lock.yaml"), "utf8");
/** Every version of `pkg` the lockfile installs (its `packages:` keys, `  pkg@x.y.z:`). */
const lockVersions = (pkg: string) => {
  const escaped = pkg.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return [...new Set([...lock.matchAll(new RegExp(String.raw`^ {2}'?${escaped}@(\d+\.\d+\.\d+[^:'\s(]*)'?:`, "gm"))].map((m) => m[1]))];
};
const overrides = (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { pnpm?: { overrides?: Record<string, string> } }).pnpm?.overrides ?? {};

/**
 * Where `name` is installed as seen from a package directory: Node's lookup (each node_modules up the tree), read on
 * disk, so a package whose "exports" map hides its package.json (@tiptap/pm, isomorphic-dompurify) is still found.
 */
const pkgDirFrom = (fromDir: string, name: string): string => {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name, "package.json");
    if (existsSync(candidate)) return dirname(realpathSync(candidate));
    if (dirname(dir) === dir) throw new Error(`${name} is not installed where ${fromDir} would load it`);
  }
};
/** Where a package's own package.json lives, resolved from apps/web through each parent in turn. */
const dirVia = (chain: string[]) => chain.reduce((from, name) => pkgDirFrom(from, name), WEB);
/** The installed version of `chain`'s last package, resolved from apps/web through each parent in turn. */
const resolvedVia = (chain: string[]): string =>
  (JSON.parse(readFileSync(join(dirVia(chain), "package.json"), "utf8")) as { version: string }).version;

/** The web's own path to each package (what the web runtime loads). */
/** [package, the chain apps/web resolves it through, the major line (when the package has more than one)]. */
const WEB_PATHS: Array<[string, string[], number?]> = [
  ["fflate", ["jspdf", "fflate"]],
  ["baseline-browser-mapping", ["next", "baseline-browser-mapping"]],
  ["@babel/core", ["next", "styled-jsx", "@babel/core"]],
  ["brace-expansion", ["@sentry/nextjs", "@sentry/node", "@fastify/otel", "minimatch", "brace-expansion"], 5],
  ["fast-uri", ["@sentry/nextjs", "@sentry/webpack-plugin", "webpack", "schema-utils", "ajv", "fast-uri"], 3],
  ["prosemirror-view", ["@tiptap/pm", "prosemirror-view"]],
  ["markdown-it", ["@tiptap/pm", "prosemirror-markdown", "markdown-it"]],
  ["linkify-it", ["@tiptap/pm", "prosemirror-markdown", "markdown-it", "linkify-it"]],
  ["lodash", ["recharts", "lodash"]],
  ["undici", ["isomorphic-dompurify", "jsdom", "undici"]],
  ["tmp", ["exceljs", "tmp"]],
  ["dompurify", ["isomorphic-dompurify", "dompurify"]],
];

describe("P378a: the web runtime's transitive dependencies are outside every advisory fixed in range", () => {
  for (const line of LINES) {
    const tag = `${line.pkg}@${line.major}`;
    it(`${tag}: the root override "${line.override}" has a floor at or above ${line.fixed} (${line.advisories.join(", ")})`, () => {
      const floor = overrides[line.override];
      expect(floor, `no root override "${line.override}"`).toBeTruthy();
      expect(atLeast(floor!, line.fixed), `"${line.override}": "${floor}" allows a version below ${line.fixed}`).toBe(true);
      expect(parts(floor!).nums[0], `"${line.override}" moves ${line.pkg} off its ${line.major}.x line`).toBe(line.major);
    });
    it(`${tag}: every ${line.major}.x in pnpm-lock.yaml is at or above ${line.fixed}`, () => {
      const versions = lockVersions(line.pkg).filter((v) => parts(v).nums[0] === line.major);
      expect(versions.length, `no ${tag} in the lockfile: the reader is broken, or the line is gone (re-check)`).toBeGreaterThan(0);
      expect(versions.filter((v) => !atLeast(v, line.fixed)), `${tag} versions below ${line.fixed}`).toEqual([]);
    });
  }
  for (const [pkg, chain, major] of WEB_PATHS) {
    const line = LINES.find((l) => l.pkg === pkg && (major === undefined || l.major === major))!;
    it(`${pkg}: what apps/web loads through ${chain.slice(0, -1).join(" > ")} is at or above ${line.fixed}`, () => {
      const version = resolvedVia(chain);
      expect(atLeast(version, line.fixed), `${chain.join(" > ")} resolves ${version}`).toBe(true);
    });
  }
  it("jsdom gets the undici its own range declares or a patched 6.x (the root override had held it at 6.25.0)", () => {
    const declared = (JSON.parse(readFileSync(join(dirVia(["isomorphic-dompurify", "jsdom"]), "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies.undici;
    expect(declared, "jsdom's undici range").toBeTruthy();
    expect(atLeast(resolvedVia(["isomorphic-dompurify", "jsdom", "undici"]), "6.29.1")).toBe(true);
  });
  it("the editor loads one copy of each ProseMirror core package (a second prosemirror-model breaks its instanceof checks)", () => {
    // prosemirror-view 1.42.3 and later declare prosemirror-model ^1.25.12; the rest of @tiptap/pm had resolved 1.25.4.
    for (const pkg of ["prosemirror-model", "prosemirror-state", "prosemirror-transform", "prosemirror-view"]) {
      expect(lockVersions(pkg), `${pkg} versions in the lockfile`).toHaveLength(1);
    }
    const viaView = resolvedVia(["@tiptap/pm", "prosemirror-view", "prosemirror-model"]);
    const viaState = resolvedVia(["@tiptap/pm", "prosemirror-state", "prosemirror-model"]);
    expect(viaView, "the model prosemirror-view loads is the one prosemirror-state loads").toBe(viaState);
  });
  it("the comparison itself", () => {
    expect(atLeast("1.41.6", "1.42.3")).toBe(false);
    expect(atLeast("^1.42.3", "1.42.3")).toBe(true);
    expect(atLeast("6.25.0", "6.29.1")).toBe(false);
    expect(atLeast("^6.24.0", "6.29.1")).toBe(false);
    expect(atLeast("4.17.23", "4.18.1")).toBe(false);
    expect(atLeast("1.1.14", "1.1.21")).toBe(false);
    expect(atLeast("1.1.22", "1.1.21")).toBe(true);
    expect(atLeast("3.4.17-rc.1", "3.4.17")).toBe(false);
    for (const range of ["<3", "*", "", ">=1.0.0 <2", "1.x"]) expect(atLeast(range, "1.0.0"), range).toBe(false);
  });
  it("the lockfile reader finds versions (a control: postcss and react are there)", () => {
    expect(lockVersions("react").length).toBeGreaterThan(0);
    expect(lockVersions("postcss").length).toBeGreaterThan(0);
  });
});
