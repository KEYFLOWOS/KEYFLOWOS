/**
 * P304 DEP-CRIT-DEV-TOOLING (D-331, D-332):
 * Dev-tooling dependencies carry zero critical advisories across manifests,
 * installed node_modules, and pnpm-lock.yaml:
 *
 * - vitest: >=3.2.6 in every workspace declaring it (apps/server, apps/web,
 *   packages/api, packages/db) and every lockfile entry (GHSA-5xrq-8626-4rwp).
 * - tinypool: either eliminated from pnpm-lock.yaml (e.g. Vitest 4+) or every
 *   lockfile entry >=2.1.2 (GHSA-85c8-ppgw-ccpr, GHSA-5gmw-xhrv-c9v3).
 * - storybook + @storybook/core (and workspace @storybook/* addons): >=8.6.19
 *   in packages/ui/package.json, installed node_modules, and every lockfile
 *   entry (GHSA-f2ph-cmg5-wxc8).
 * - tar: every lockfile entry remains >=7.5.19 (GHSA-23hp-3jrh-7fpw, closed
 *   in P303 #340; pinned here against regression).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const SERVER = join(__dirname, '..', '..', '..');
const ROOT = join(SERVER, '..', '..');
const LOCKFILE = join(ROOT, 'pnpm-lock.yaml');

const WORKSPACE_PKGS = {
  server: join(ROOT, 'apps', 'server', 'package.json'),
  web: join(ROOT, 'apps', 'web', 'package.json'),
  api: join(ROOT, 'packages', 'api', 'package.json'),
  db: join(ROOT, 'packages', 'db', 'package.json'),
  ui: join(ROOT, 'packages', 'ui', 'package.json'),
} as const;

/** Matches one simple semver floor comparator (^, ~, =, >=, or bare) and a full major.minor.patch. */
const SIMPLE = /^(?:\^|~|=|>=)?\s*v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function parseSemver(v: string): { nums: [number, number, number]; prerelease: boolean } {
  const bare = v.trim().replace(/^[^\d]*/, '').split('+')[0];
  const [core, ...pre] = bare.split('-');
  const [maj = 0, min = 0, pat = 0] = core.split('.').slice(0, 3).map((n) => Number(n) || 0);
  return { nums: [maj, min, pat], prerelease: pre.length > 0 };
}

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

function declared(pkgJsonPath: string, name: string): string {
  const pkg = readPkg(pkgJsonPath);
  return pkg.dependencies?.[name] ?? pkg.devDependencies?.[name] ?? '';
}

function installedVersion(fromPkgJson: string, name: string): string {
  const req = createRequire(fromPkgJson);
  const resolved = req.resolve(`${name}/package.json`);
  const pkg = readPkg(resolved);
  return pkg.version ?? '';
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

function lockfileVersions(pkgName: string): string[] {
  return parseLockfileVersions(readFileSync(LOCKFILE, 'utf8'), pkgName);
}

describe('P304: semver comparator and lockfile parser helpers', () => {
  it('compares simple ranges and rejects prereleases, wildcards, and compound ranges', () => {
    expect(atLeast('2.1.9', '3.2.6')).toBe(false);
    expect(atLeast('^3.2.6', '3.2.6')).toBe(true);
    expect(atLeast('^4.1.12', '3.2.6')).toBe(true);
    expect(atLeast('1.1.1', '2.1.2')).toBe(false);
    expect(atLeast('2.1.1', '2.1.2')).toBe(false);
    expect(atLeast('2.1.2', '2.1.2')).toBe(true);
    expect(atLeast('8.6.14', '8.6.19')).toBe(false);
    expect(atLeast('8.6.19', '8.6.19')).toBe(true);
    expect(atLeast('8.6.19-rc.1', '8.6.19')).toBe(false);
    for (const bad of ['<4.0.0', '>3.2.6', '3.x', '*', '', 'latest', '>=3.2.6 <4', '3.2.6 || 2.1.9']) {
      expect(atLeast(bad, '3.2.6'), `"${bad}" must be refused`).toBe(false);
    }
  });

  it('parseLockfileVersions ignores overrides: and reads packages: and peer-suffixed snapshots:', () => {
    const sample = [
      'lockfileVersion: "9.0"',
      'overrides:',
      '  tinypool@1.1.1: ^2.1.2',
      'packages:',
      "  'vitest@4.1.12':",
      '    resolution: {}',
      "  '@storybook/core@8.6.19':",
      '    resolution: {}',
      'snapshots:',
      "  'vitest@4.1.12(@types/node@20.19.31)':",
      '    dependencies: {}',
      "  'storybook@8.6.14':",
      '    dependencies: {}',
    ].join('\n');
    expect(parseLockfileVersions(sample, 'tinypool')).toEqual([]);
    expect(parseLockfileVersions(sample, 'vitest')).toEqual(['4.1.12']);
    expect(parseLockfileVersions(sample, '@storybook/core')).toEqual(['8.6.19']);
    expect(parseLockfileVersions(sample, 'storybook')).toEqual(['8.6.14']);
  });
});

describe('P304: dev-tooling critical advisories are cleared across manifests, install, and lockfile', () => {
  const VITEST_WORKSPACES: Array<[string, string]> = [
    ['apps/server', WORKSPACE_PKGS.server],
    ['apps/web', WORKSPACE_PKGS.web],
    ['packages/api', WORKSPACE_PKGS.api],
    ['packages/db', WORKSPACE_PKGS.db],
  ];

  for (const [label, pkgPath] of VITEST_WORKSPACES) {
    it(`vitest (${label}): declared and installed >= 3.2.6 (GHSA-5xrq-8626-4rwp)`, () => {
      const range = declared(pkgPath, 'vitest');
      expect(range, `vitest missing from ${label}`).not.toBe('');
      expect(atLeast(range, '3.2.6'), `${label} declares vitest="${range}" (< 3.2.6)`).toBe(true);

      const installed = installedVersion(pkgPath, 'vitest');
      expect(atLeast(installed, '3.2.6'), `${label} installed vitest=${installed} (< 3.2.6)`).toBe(true);
    });
  }

  it('vitest: every pnpm-lock.yaml entry is >= 3.2.6', () => {
    const versions = lockfileVersions('vitest');
    expect(versions.length).toBeGreaterThan(0);
    for (const v of versions) {
      expect(atLeast(v, '3.2.6'), `pnpm-lock.yaml contains vulnerable vitest@${v}`).toBe(true);
    }
  });

  it('tinypool: eliminated from pnpm-lock.yaml or every entry >= 2.1.2 (GHSA-85c8-ppgw-ccpr, GHSA-5gmw-xhrv-c9v3)', () => {
    const versions = lockfileVersions('tinypool');
    for (const v of versions) {
      expect(atLeast(v, '2.1.2'), `pnpm-lock.yaml contains vulnerable tinypool@${v}`).toBe(true);
    }
  });

  const STORYBOOK_UI_PINS = [
    'storybook',
    '@storybook/addon-essentials',
    '@storybook/addon-interactions',
    '@storybook/react-vite',
  ] as const;

  for (const name of STORYBOOK_UI_PINS) {
    it(`${name} (packages/ui): declared and installed >= 8.6.19 (GHSA-f2ph-cmg5-wxc8)`, () => {
      const range = declared(WORKSPACE_PKGS.ui, name);
      expect(range, `${name} missing from packages/ui/package.json`).not.toBe('');
      expect(atLeast(range, '8.6.19'), `packages/ui declares ${name}="${range}" (< 8.6.19)`).toBe(true);

      const installed = installedVersion(WORKSPACE_PKGS.ui, name);
      expect(atLeast(installed, '8.6.19'), `packages/ui installed ${name}=${installed} (< 8.6.19)`).toBe(true);
    });
  }

  for (const pkgName of ['storybook', '@storybook/core'] as const) {
    it(`${pkgName}: every pnpm-lock.yaml entry is >= 8.6.19`, () => {
      const versions = lockfileVersions(pkgName);
      expect(versions.length).toBeGreaterThan(0);
      for (const v of versions) {
        expect(atLeast(v, '8.6.19'), `pnpm-lock.yaml contains vulnerable ${pkgName}@${v}`).toBe(true);
      }
    });
  }

  it('tar: every pnpm-lock.yaml entry stays >= 7.5.19 (GHSA-23hp-3jrh-7fpw)', () => {
    const versions = lockfileVersions('tar');
    expect(versions.length).toBeGreaterThan(0);
    for (const v of versions) {
      expect(atLeast(v, '7.5.19'), `pnpm-lock.yaml regressed to vulnerable tar@${v}`).toBe(true);
    }
  });

  it('every workspace vitest config file referenced in CI still exists', () => {
    const requiredConfigs = [
      'apps/server/vitest.config.ts',
      'apps/server/vitest.unit.config.ts',
      'apps/server/vitest.integration.config.ts',
      'apps/server/vitest.e2e.config.ts',
      'apps/server/vitest.smoke.config.ts',
      'apps/web/vitest.config.ts',
      'packages/api/vitest.config.ts',
      'packages/db/vitest.config.ts',
    ];
    for (const rel of requiredConfigs) {
      expect(existsSync(join(ROOT, rel)), `Missing vitest config: ${rel}`).toBe(true);
    }
  });
});
