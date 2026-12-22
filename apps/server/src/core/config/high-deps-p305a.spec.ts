/**
 * P305a DEP-HIGH-TRIAGE Wave 1 (D-331, D-332):
 * Clears all 27 non-major HIGH advisory package families across manifests,
 * root pnpm.overrides, and pnpm-lock.yaml (~87 of 98 remaining HIGH advisories
 * post-P304), leaving only the 4 major-upgrade families (multer 2, sharp 0.35 +
 * @opentelemetry/propagator-jaeger, zod 4 + deepmerge-ts 8) to P305b–P305d.
 *
 * Also pins existing P302/P303/P304 critical floors (tar, proxy-addr,
 * sanitize-html, vitest, tinypool, @storybook/core) against regression.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SERVER = join(__dirname, '..', '..', '..');
const ROOT = join(SERVER, '..', '..');
const LOCKFILE = join(ROOT, 'pnpm-lock.yaml');
const ROOT_PKG = join(ROOT, 'package.json');
const SERVER_PKG = join(SERVER, 'package.json');

const SIMPLE = /^(?:\^|~|=|>=)?\s*v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function parseSemver(v: string): { nums: [number, number, number]; prerelease: boolean } {
  const bare = v.trim().replace(/^[^\d]*/, '').split('+')[0];
  const [core, ...pre] = bare.split('-');
  const [maj = 0, min = 0, pat = 0] = core.split('.').slice(0, 3).map((n) => Number(n) || 0);
  return { nums: [maj, min, pat], prerelease: pre.length > 0 };
}

/**
 * Packages a later packet removed from the dependency graph entirely. Absence
 * is allowed for these only; if one comes back it must still meet its floor
 * (the loop below checks every resolved version), and the root override stays.
 * - smol-toml: its only path was @vercel/node 5.7 > @vercel/build-utils 13.21 >
 *   @vercel/python-analysis; P305d moved @vercel/node to 5.10 (build-utils 14,
 *   which no longer depends on python-analysis) to drop that path's zod 3.22.4.
 * - tinypool: its only path was vitest 3.x; upgrading vitest to 4.1.12 removed
 *   tinypool from the graph (Vitest 4 uses its own built-in worker pool).
 *   The root "tinypool": "^2.1.2" override remains pinned below.
 */
const LEFT_THE_GRAPH = new Set<string>(['smol-toml', 'tinypool']);

function atLeast(v: string, min: string): boolean {
  if (!SIMPLE.test(v.trim())) return false;
  const a = parseSemver(v);
  const b = parseSemver(min);
  for (let i = 0; i < 3; i++) {
    if (a.nums[i] !== b.nums[i]) return a.nums[i] > b.nums[i];
  }
  return !a.prerelease || b.prerelease;
}

interface PkgJson {
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function readPkg(pkgJsonPath: string): PkgJson {
  return JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as PkgJson;
}

function parseLockfileVersions(lockContent: string, pkgName: string): string[] {
  const pkgIdx = lockContent.indexOf('\npackages:\n');
  if (pkgIdx < 0) {
    throw new Error('pnpm-lock.yaml missing top-level packages: section');
  }
  const body = lockContent.slice(pkgIdx);
  const escaped = pkgName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(
    `^ {2}['"]?${escaped}@(\\d+\\.\\d+\\.\\d+[^:'"\\s(]*)(?:\\([^'"\\r\\n:]*\\))?['"]?:`,
    'gm',
  );
  return [...new Set([...body.matchAll(re)].map((m) => m[1]))];
}

const SINGLE_MAJOR_FLOORS: ReadonlyArray<readonly [string, string]> = [
  ['@xmldom/xmldom', '0.8.15'],
  ['browserslist', '4.28.7'],
  ['fast-uri', '3.1.7'],
  ['axios', '1.20.0'],
  ['follow-redirects', '1.16.2'],
  ['flatted', '3.4.2'],
  ['lodash', '4.18.0'],
  ['fast-xml-builder', '1.1.7'],
  ['tmp', '0.2.6'],
  ['form-data', '4.0.6'],
  ['linkify-it', '5.0.2'],
  ['socket.io-parser', '4.2.7'],
  ['ip-address', '10.3.1'],
  ['smol-toml', '1.7.1'],
  ['engine.io', '6.6.10'],
  ['source-map-js', '1.2.2'],
  ['compression', '1.8.2'],
  ['prosemirror-view', '1.42.3'],
  ['joi', '17.13.9'],
  ['@modelcontextprotocol/sdk', '1.32.0'],
  ['markdown-it', '14.3.3'],
  ['effect', '3.22.1'],
];

/** Multi-major packages where each major line has its own patched floor (preserves CJS/ESM compatibility). */
const MULTI_MAJOR_FLOORS: Readonly<Record<string, Readonly<Record<number, string>>>> = {
  undici: { 4: '6.29.1', 5: '6.29.1', 6: '6.29.1', 7: '7.16.0', 8: '8.12.2' },
  'brace-expansion': { 1: '1.1.20', 2: '2.1.6', 3: '5.0.11', 4: '5.0.11', 5: '5.0.11' },
  'js-yaml': { 3: '3.15.2', 4: '4.3.2' },
  'body-parser': { 1: '1.20.9', 2: '2.4.0' },
  nanoid: { 3: '3.3.8', 4: '5.1.16', 5: '5.1.16' },
};

const DIRECT_SERVER_FLOORS: ReadonlyArray<readonly [string, string]> = [
  ['@modelcontextprotocol/sdk', '1.32.0'],
  ['axios', '1.20.0'],
  ['compression', '1.8.2'],
  ['undici', '6.29.1'],
];

describe('P305a (DEP-HIGH-TRIAGE Wave 1): non-major HIGH advisories patched in lockfile & manifests', () => {
  const lockContent = readFileSync(LOCKFILE, 'utf8');

  it('atLeast helper compares semver floors and rejects prereleases/ranges', () => {
    expect(atLeast('1.16.0', '1.20.0')).toBe(false);
    expect(atLeast('^1.20.0', '1.20.0')).toBe(true);
    expect(atLeast('0.8.13', '0.8.15')).toBe(false);
    expect(atLeast('0.8.15', '0.8.15')).toBe(true);
    expect(atLeast('1.20.0-rc.1', '1.20.0')).toBe(false);
    expect(atLeast('*', '1.0.0')).toBe(false);
    expect(atLeast('^1.20.0 || ^2.0.0', '1.20.0')).toBe(false);
    expect(atLeast('>=1.20.0 <2.0.0', '1.20.0')).toBe(false);
    expect(atLeast('1.x', '1.0.0')).toBe(false);
    expect(atLeast('latest', '1.0.0')).toBe(false);
    expect(atLeast('', '1.0.0')).toBe(false);
  });

  it('parseLockfileVersions extracts scoped, quoted, and peer-qualified versions and throws if packages: is missing', () => {
    const sample = [
      'lockfileVersion: "9.0"',
      'packages:',
      "  '@xmldom/xmldom@0.8.15':",
      '    resolution: {integrity: sha512-x}',
      '  undici@6.29.1:',
      '    resolution: {integrity: sha512-y}',
      "  'undici@8.14.0(react@19.0.0)':",
      '    resolution: {integrity: sha512-z}',
      '  not-undici@1.0.0:',
      '    resolution: {integrity: sha512-w}',
    ].join('\n');
    expect(parseLockfileVersions(sample, '@xmldom/xmldom')).toEqual(['0.8.15']);
    expect(parseLockfileVersions(sample, 'undici')).toEqual(['6.29.1', '8.14.0']);
    expect(() => parseLockfileVersions('lockfileVersion: "9.0"\n', 'undici')).toThrow(
      /missing top-level packages:/,
    );
  });

  it('apps/server/package.json declares and node_modules installs patched floors for direct HIGH-advisory dependencies', () => {
    const pkg = readPkg(SERVER_PKG);
    for (const [name, min] of DIRECT_SERVER_FLOORS) {
      const range = pkg.dependencies?.[name] ?? '';
      expect(
        atLeast(range, min),
        `apps/server/package.json dependencies["${name}"]="${range}" must be >= ${min}`,
      ).toBe(true);
      const installed = readPkg(join(SERVER, 'node_modules', name, 'package.json'));
      expect(
        atLeast(installed.version ?? '', min),
        `installed apps/server/node_modules/${name} version="${installed.version ?? ''}" must be >= ${min}`,
      ).toBe(true);
    }
  });

  it('every single-major HIGH-advisory package in pnpm-lock.yaml is tracked and meets its patched floor', () => {
    const violations: string[] = [];
    for (const [pkg, min] of SINGLE_MAJOR_FLOORS) {
      const versions = parseLockfileVersions(lockContent, pkg);
      if (!LEFT_THE_GRAPH.has(pkg)) {
        expect(versions.length, `${pkg} expected in pnpm-lock.yaml`).toBeGreaterThan(0);
      }
      for (const ver of versions) {
        if (!atLeast(ver, min)) {
          violations.push(`${pkg}@${ver} < ${min}`);
        }
      }
    }
    expect(violations, `Unpatched single-major HIGH packages in pnpm-lock.yaml`).toEqual([]);
  });

  it('every multi-major HIGH-advisory package in pnpm-lock.yaml meets its per-major patched floor (fail-closed on unmapped majors)', () => {
    const violations: string[] = [];
    for (const [pkg, floors] of Object.entries(MULTI_MAJOR_FLOORS)) {
      const versions = parseLockfileVersions(lockContent, pkg);
      expect(versions.length, `${pkg} expected in pnpm-lock.yaml`).toBeGreaterThan(0);
      for (const ver of versions) {
        const major = parseSemver(ver).nums[0];
        const min = floors[major];
        if (!min) {
          violations.push(`${pkg}@${ver} has unmapped major ${major}`);
          continue;
        }
        if (!atLeast(ver, min)) {
          violations.push(`${pkg}@${ver} < ${min} (major ${major})`);
        }
      }
    }
    expect(violations, `Unpatched multi-major HIGH packages in pnpm-lock.yaml`).toEqual([]);
  });

  it('unifies prosemirror-model onto a single lockfile version (prevents Tiptap Fragment instanceof mismatch)', () => {
    const versions = parseLockfileVersions(lockContent, 'prosemirror-model');
    expect(versions.length, `prosemirror-model must resolve to a single version, found: ${versions.join(', ')}`).toBe(1);
    expect(atLeast(versions[0], '1.25.13'), `prosemirror-model@${versions[0]} must be >= 1.25.13`).toBe(true);
  });

  it('preserves P302/P303/P304 critical floors (no regression in tar, proxy-addr, sanitize-html, vitest, tinypool, @storybook/core)', () => {
    const criticalFloors: ReadonlyArray<readonly [string, string]> = [
      ['tar', '7.5.19'],
      ['proxy-addr', '2.0.8'],
      ['sanitize-html', '2.18.2'],
      ['vitest', '3.2.6'],
      ['tinypool', '2.1.2'],
      ['@storybook/core', '8.6.19'],
    ];
    for (const [pkg, min] of criticalFloors) {
      const versions = parseLockfileVersions(lockContent, pkg);
      if (!LEFT_THE_GRAPH.has(pkg)) {
        expect(versions.length, `${pkg} must remain tracked in pnpm-lock.yaml`).toBeGreaterThan(0);
      }
      for (const ver of versions) {
        expect(atLeast(ver, min), `${pkg}@${ver} regressed below critical floor ${min}`).toBe(true);
      }
    }
    expect(readFileSync(ROOT_PKG, 'utf8')).toContain('"tinypool"');
  });
});
