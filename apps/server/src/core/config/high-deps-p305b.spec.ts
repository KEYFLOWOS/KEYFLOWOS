/**
 * P305b+c DEP-HIGH-TRIAGE Wave 2 (D-331, D-332, Owner Ruling Option A #273 7257301298):
 * Closes 8 of the 10 remaining HIGH advisories repo-wide (cutting HIGHs 10 -> 2,
 * leaving only zod 4 + deepmerge-ts 8 for coordinated P305d/P401):
 *   - multer >= 2.5.0 (4 HIGH DoS advisories, single lockfile version across
 *     direct apps/server and @nestjs/platform-express; @types/multer >= 2.0.0)
 *   - sharp >= 0.35.5 (3 HIGH libvips/libheif/librsvg advisories, unified single
 *     version across next and @livekit/agents)
 *   - @opentelemetry/propagator-jaeger >= 2.9.0 (1 HIGH JaegerPropagator
 *     malformed uber-trace-id header DoS, single version)
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import multer, { memoryStorage } from 'multer';

const SERVER = join(__dirname, '..', '..', '..');
const ROOT = join(SERVER, '..', '..');
const LOCKFILE = join(ROOT, 'pnpm-lock.yaml');
const SERVER_PKG = join(SERVER, 'package.json');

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
  name?: string;
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function readPkg(pkgJsonPath: string): PkgJson {
  return JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as PkgJson;
}

function findPackageJson(entryPath: string, expectedName: string): PkgJson {
  let dir = dirname(realpathSync(entryPath));
  for (let i = 0; i < 6; i++) {
    const candidate = join(dir, 'package.json');
    if (existsSync(candidate)) {
      const pkg = readPkg(candidate);
      if (pkg.name === expectedName) return pkg;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`Could not locate package.json for ${expectedName} from ${entryPath}`);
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

const WAVE2_SINGLE_VERSION_FLOORS: ReadonlyArray<readonly [string, string]> = [
  ['multer', '2.5.0'],
  ['sharp', '0.35.5'],
];

const JAEGER_PROPAGATOR_PKG = '@opentelemetry/propagator-jaeger';
const JAEGER_PROPAGATOR_MIN = '2.9.0';

describe('P305b+c (DEP-HIGH-TRIAGE Wave 2): multer 2.5+, sharp 0.35.5+, @opentelemetry/propagator-jaeger 2.9+', () => {
  const lockContent = readFileSync(LOCKFILE, 'utf8');

  it('atLeast rejects prereleases and compound ranges', () => {
    expect(atLeast('2.5.0', '2.5.0')).toBe(true);
    expect(atLeast('^2.5.0', '2.5.0')).toBe(true);
    expect(atLeast('2.5.0-rc.1', '2.5.0')).toBe(false);
    expect(atLeast('>=2.5.0 <3.0.0', '2.5.0')).toBe(false);
    expect(atLeast('*', '2.5.0')).toBe(false);
  });

  it('apps/server/package.json and installed node_modules pin multer >= 2.5.0 and @types/multer >= 2.0.0', () => {
    const pkg = readPkg(SERVER_PKG);
    const multerRange = pkg.dependencies?.multer ?? '';
    expect(
      atLeast(multerRange, '2.5.0'),
      `apps/server/package.json dependencies.multer="${multerRange}" must be >= 2.5.0`,
    ).toBe(true);
    const typesMulterRange = pkg.devDependencies?.['@types/multer'] ?? '';
    expect(
      atLeast(typesMulterRange, '2.0.0'),
      `apps/server/package.json devDependencies["@types/multer"]="${typesMulterRange}" must be >= 2.0.0`,
    ).toBe(true);

    const installedMulter = readPkg(join(SERVER, 'node_modules', 'multer', 'package.json'));
    expect(
      atLeast(installedMulter.version ?? '', '2.5.0'),
      `installed apps/server/node_modules/multer="${installedMulter.version ?? ''}" must be >= 2.5.0`,
    ).toBe(true);

    const expressReal = realpathSync(
      join(SERVER, 'node_modules', '@nestjs', 'platform-express', 'package.json'),
    );
    const expressReq = createRequire(expressReal);
    const expressMulter = readPkg(expressReq.resolve('multer/package.json'));
    expect(
      atLeast(expressMulter.version ?? '', '2.5.0'),
      `installed @nestjs/platform-express -> multer="${expressMulter.version ?? ''}" must be >= 2.5.0`,
    ).toBe(true);
  });

  it('unifies multer and sharp onto single patched lockfile versions and ensures @opentelemetry/propagator-jaeger is removed or >= 2.9.0', () => {
    const violations: string[] = [];
    for (const [pkg, min] of WAVE2_SINGLE_VERSION_FLOORS) {
      const versions = parseLockfileVersions(lockContent, pkg);
      if (versions.length !== 1) {
        violations.push(`${pkg} expected 1 unified version, found [${versions.join(', ')}]`);
        continue;
      }
      if (!atLeast(versions[0], min)) {
        violations.push(`${pkg}@${versions[0]} < ${min}`);
      }
    }
    const jaegerVersions = parseLockfileVersions(lockContent, JAEGER_PROPAGATOR_PKG);
    if (jaegerVersions.length > 1) {
      violations.push(
        `${JAEGER_PROPAGATOR_PKG} expected 0 (removed in OTel v2) or 1 unified version, found [${jaegerVersions.join(', ')}]`,
      );
    } else if (jaegerVersions.length === 1 && !atLeast(jaegerVersions[0], JAEGER_PROPAGATOR_MIN)) {
      violations.push(`${JAEGER_PROPAGATOR_PKG}@${jaegerVersions[0]} < ${JAEGER_PROPAGATOR_MIN}`);
    }
    expect(violations, 'Unpatched or split Wave 2 HIGH packages in pnpm-lock.yaml').toEqual([]);
  });

  it('multer memoryStorage and single-file middleware factory remain runtime-compatible', () => {
    const storage = memoryStorage();
    expect(typeof storage._handleFile).toBe('function');
    expect(typeof storage._removeFile).toBe('function');
    const middleware = multer({ storage, limits: { fileSize: 1024 } }).single('file');
    expect(typeof middleware).toBe('function');
  });

  it('JaegerPropagator is either removed by OTel SDK v2 (>= 2.8.0) or >= 2.9.0 and safe against malformed uber-trace-id headers', () => {
    const lkReal = realpathSync(
      join(ROOT, 'apps', 'voice-agent', 'node_modules', '@livekit', 'agents', 'package.json'),
    );
    const lkReq = createRequire(lkReal);
    const sdkReal = realpathSync(lkReq.resolve('@opentelemetry/sdk-trace-node/package.json'));
    const sdkPkg = readPkg(sdkReal);
    const sdkReq = createRequire(sdkReal);

    const jaegerVersions = parseLockfileVersions(lockContent, JAEGER_PROPAGATOR_PKG);
    if (jaegerVersions.length === 0) {
      // OTel JS SDK v2 dropped @opentelemetry/propagator-jaeger entirely; verify @livekit/agents
      // uses OTel SDK v2 (>= 2.8.0) and @opentelemetry/core >= 2.8.0 so the vulnerable v1 tree is gone.
      expect(
        atLeast(sdkPkg.version ?? '', '2.8.0'),
        `installed @opentelemetry/sdk-trace-node="${sdkPkg.version ?? ''}" must be >= 2.8.0 when ${JAEGER_PROPAGATOR_PKG} is absent`,
      ).toBe(true);
      const corePkg = readPkg(lkReq.resolve('@opentelemetry/core/package.json'));
      expect(
        atLeast(corePkg.version ?? '', '2.8.0'),
        `installed @opentelemetry/core="${corePkg.version ?? ''}" must be >= 2.8.0`,
      ).toBe(true);
      return;
    }

    const jaegerPkg = readPkg(sdkReq.resolve('@opentelemetry/propagator-jaeger/package.json'));
    const { JaegerPropagator } = sdkReq('@opentelemetry/propagator-jaeger') as {
      JaegerPropagator: new () => {
        extract: (ctx: unknown, carrier: Record<string, string>, getter: unknown) => unknown;
      };
    };
    const { ROOT_CONTEXT, defaultTextMapGetter } = sdkReq('@opentelemetry/api') as {
      ROOT_CONTEXT: unknown;
      defaultTextMapGetter: unknown;
    };
    const propagator = new JaegerPropagator();
    for (const malformed of ['%E0%A4%A', '%ZZ:1:0:1', '%']) {
      expect(
        () => propagator.extract(ROOT_CONTEXT, { 'uber-trace-id': malformed }, defaultTextMapGetter),
        `JaegerPropagator.extract threw on malformed header "${malformed}"`,
      ).not.toThrow();
    }
    expect(
      atLeast(jaegerPkg.version ?? '', JAEGER_PROPAGATOR_MIN),
      `installed @opentelemetry/propagator-jaeger="${jaegerPkg.version ?? ''}" must be >= ${JAEGER_PROPAGATOR_MIN}`,
    ).toBe(true);
  });

  it('sharp >= 0.35.5 is installed for both next and @livekit/agents and encodes an in-memory PNG', async () => {
    const webReq = createRequire(join(ROOT, 'apps', 'web', 'package.json'));
    const nextReal = realpathSync(webReq.resolve('next/package.json'));
    const nextReq = createRequire(nextReal);
    const nextSharpPkg = findPackageJson(nextReq.resolve('sharp'), 'sharp');
    expect(
      atLeast(nextSharpPkg.version ?? '', '0.35.5'),
      `next -> sharp="${nextSharpPkg.version ?? ''}" must be >= 0.35.5`,
    ).toBe(true);

    const lkReal = realpathSync(
      join(ROOT, 'apps', 'voice-agent', 'node_modules', '@livekit', 'agents', 'package.json'),
    );
    const lkReq = createRequire(lkReal);
    const lkSharpPkg = findPackageJson(lkReq.resolve('sharp'), 'sharp');
    expect(
      atLeast(lkSharpPkg.version ?? '', '0.35.5'),
      `@livekit/agents -> sharp="${lkSharpPkg.version ?? ''}" must be >= 0.35.5`,
    ).toBe(true);

    const sharpFn = nextReq('sharp') as (input: {
      create: {
        width: number;
        height: number;
        channels: number;
        background: { r: number; g: number; b: number; alpha: number };
      };
    }) => { png: () => { toBuffer: () => Promise<Buffer> } };
    const png = await sharpFn({
      create: { width: 2, height: 2, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 1 } },
    })
      .png()
      .toBuffer();
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  });
});
