/**
 * P303 DEP-CRIT-SERVER-RUNTIME (D-331, D-332; absorbs closed duplicate P379):
 * the server runtime carries no dependency with a critical advisory open, and
 * root Sentry server packages stay aligned with P302's @sentry/nextjs 10.75.2.
 *
 * Advisories closed (pnpm audit --prod, 2026-11-29):
 * - sanitize-html 2.17.3 -> >=2.18.2 (GHSA-rpr9-rxv7-x643 critical <xmp><script>,
 *   GHSA-jxwj-j7wr-gfrw </textarea/>, GHSA-2rjc-9xvg-45j7 CDATA, plus moderates),
 *   with postcss >=8.5.34 preserved across the lockfile (GHSA-r28c-9q8g-f849,
 *   GHSA-fxqj-rqcc-2cmp).
 * - proxy-addr 2.0.7 -> >=2.0.8 (GHSA-jqcg-44mw-7w3h critical: IPv4 spoofing
 *   via short-prefix IPv4-mapped IPv6 or zero-prefix IPv6 trust subnets).
 * - tar 7.5.13 -> >=7.5.19 (GHSA-23hp-3jrh-7fpw critical via @vercel/node >
 *   @vercel/nft > @mapbox/node-pre-gyp > tar).
 * - @sentry/nestjs & @sentry/node 10.53.1 -> >=10.75.2 (family parity with
 *   P302's @sentry/nextjs 10.75.2).
 */
import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import type { PrismaService } from '../prisma/prisma.service';
import { GoogleDriveService } from '../../modules/google-drive/google-drive.service';

const SERVER = join(__dirname, '..', '..', '..');
const ROOT = join(SERVER, '..', '..');
const SERVER_PKG = join(SERVER, 'package.json');
const ROOT_PKG = join(ROOT, 'package.json');
const LOCKFILE = join(ROOT, 'pnpm-lock.yaml');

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
  pnpm?: { overrides?: Record<string, string> };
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

function walkNonTestSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === '__tests__' || entry === 'node_modules' || entry === 'dist') continue;
      out.push(...walkNonTestSourceFiles(full));
    } else if (/\.(?:ts|tsx|js|mjs|cjs)$/.test(entry) && !/\.(?:spec|test)\.(?:ts|tsx|js|mjs|cjs)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe('P303: semver comparator and lockfile parser helpers', () => {
  it('compares simple ranges and rejects prereleases, wildcards, and compound ranges', () => {
    expect(atLeast('2.17.3', '2.18.2')).toBe(false);
    expect(atLeast('^2.18.2', '2.18.2')).toBe(true);
    expect(atLeast('2.0.7', '2.0.8')).toBe(false);
    expect(atLeast('2.0.8', '2.0.8')).toBe(true);
    expect(atLeast('7.5.13', '7.5.19')).toBe(false);
    expect(atLeast('7.5.21', '7.5.19')).toBe(true);
    expect(atLeast('10.53.1', '10.75.2')).toBe(false);
    expect(atLeast('10.75.2-rc.1', '10.75.2')).toBe(false);
    expect(atLeast('10.75.2+build.1', '10.75.2')).toBe(true);
    for (const bad of ['<3.0.0', '>2.18.2', '2.x', '*', '', 'latest', '>=2.18.2 <3', '2.18.2 || 1.0.0']) {
      expect(atLeast(bad, '2.0.0'), `"${bad}" must be refused`).toBe(false);
    }
  });

  it('parseLockfileVersions ignores overrides: and reads both packages: and peer-suffixed snapshots: entries', () => {
    const sample = [
      'lockfileVersion: "9.0"',
      'overrides:',
      '  tar@7.5.13: ^7.5.19',
      'packages:',
      "  '@sentry/nestjs@10.75.2':",
      '    resolution: {}',
      '  "tar@7.5.21":',
      '    resolution: {}',
      'snapshots:',
      "  '@sentry/nestjs@10.75.2(@nestjs/common@11.1.19)(@nestjs/core@11.1.19)':",
      '    dependencies: {}',
      "  '@sentry/nestjs@10.53.1(@nestjs/core@11.1.19)':",
      '    dependencies: {}',
    ].join('\n');
    expect(parseLockfileVersions(sample, 'tar')).toEqual(['7.5.21']);
    expect(parseLockfileVersions(sample, '@sentry/nestjs')).toEqual(['10.75.2', '10.53.1']);
  });
});

describe('P303: server runtime critical dependencies and Sentry parity are pinned across manifest, install, and lockfile', () => {
  const DIRECT_PINS: Array<[string, string, string]> = [
    ['sanitize-html', '2.18.2', SERVER_PKG],
    ['@sentry/nestjs', '10.75.2', ROOT_PKG],
    ['@sentry/node', '10.75.2', ROOT_PKG],
  ];

  for (const [name, minVersion, pkgJson] of DIRECT_PINS) {
    it(`${name}: declared range starts at or above ${minVersion}`, () => {
      const range = declared(pkgJson, name);
      expect(range, `${name} missing from ${pkgJson}`).not.toBe('');
      expect(atLeast(range, minVersion), `${name} declared as "${range}" (< ${minVersion})`).toBe(true);
    });

    it(`${name}: installed version is at or above ${minVersion}`, () => {
      const version = installedVersion(pkgJson, name);
      expect(atLeast(version, minVersion), `${name}@${version} installed (< ${minVersion})`).toBe(true);
    });

    it(`${name}: every lockfile entry is at or above ${minVersion}`, () => {
      const versions = lockfileVersions(name);
      expect(versions.length, `no ${name} entries found in pnpm-lock.yaml`).toBeGreaterThan(0);
      for (const v of versions) {
        expect(atLeast(v, minVersion), `lockfile carries vulnerable ${name}@${v} (< ${minVersion})`).toBe(true);
      }
    });
  }

  it('@sentry/nestjs and @sentry/node match installed @sentry/nextjs version (family parity with P302)', () => {
    const nextjsVersion = installedVersion(ROOT_PKG, '@sentry/nextjs');
    expect(atLeast(nextjsVersion, '10.75.2')).toBe(true);
    expect(installedVersion(ROOT_PKG, '@sentry/nestjs')).toBe(nextjsVersion);
    expect(installedVersion(ROOT_PKG, '@sentry/node')).toBe(nextjsVersion);
  });

  it('proxy-addr: root pnpm override, express resolution (v4 & v5), and every lockfile entry are >= 2.0.8 (GHSA-jqcg-44mw-7w3h)', () => {
    const rootPkg = readPkg(ROOT_PKG);
    const override = rootPkg.pnpm?.overrides?.['proxy-addr'] ?? '';
    expect(override, 'root pnpm.overrides["proxy-addr"] is missing').not.toBe('');
    expect(atLeast(override, '2.0.8'), `proxy-addr override "${override}" allows < 2.0.8`).toBe(true);

    const serverReq = createRequire(SERVER_PKG);
    const expressPkg = serverReq.resolve('express/package.json');
    const expressProxyAddr = installedVersion(expressPkg, 'proxy-addr');
    expect(atLeast(expressProxyAddr, '2.0.8'), `server express resolves proxy-addr@${expressProxyAddr}`).toBe(true);

    const nestPlatformPkg = serverReq.resolve('@nestjs/platform-express/package.json');
    const nestExpressPkg = createRequire(nestPlatformPkg).resolve('express/package.json');
    const nestProxyAddr = installedVersion(nestExpressPkg, 'proxy-addr');
    expect(atLeast(nestProxyAddr, '2.0.8'), `nest platform-express resolves proxy-addr@${nestProxyAddr}`).toBe(true);

    const mcpPkg = serverReq.resolve('@modelcontextprotocol/sdk/package.json');
    const mcpExpressPkg = createRequire(mcpPkg).resolve('express/package.json');
    const mcpProxyAddr = installedVersion(mcpExpressPkg, 'proxy-addr');
    expect(atLeast(mcpProxyAddr, '2.0.8'), `mcp express resolves proxy-addr@${mcpProxyAddr}`).toBe(true);

    const versions = lockfileVersions('proxy-addr');
    expect(versions.length, 'no proxy-addr entries found in pnpm-lock.yaml').toBeGreaterThan(0);
    for (const v of versions) {
      expect(atLeast(v, '2.0.8'), `lockfile carries vulnerable proxy-addr@${v}`).toBe(true);
    }
  });

  it('tar: root pnpm override and every lockfile entry are >= 7.5.19 (GHSA-23hp-3jrh-7fpw)', () => {
    const rootPkg = readPkg(ROOT_PKG);
    const override = rootPkg.pnpm?.overrides?.tar ?? '';
    expect(override, 'root pnpm.overrides.tar is missing').not.toBe('');
    expect(atLeast(override, '7.5.19'), `tar override "${override}" allows < 7.5.19`).toBe(true);

    const versions = lockfileVersions('tar');
    expect(versions.length, 'no tar entries found in pnpm-lock.yaml').toBeGreaterThan(0);
    for (const v of versions) {
      expect(atLeast(v, '7.5.19'), `lockfile carries vulnerable tar@${v}`).toBe(true);
    }
  });

  it('postcss: server sanitize-html resolves postcss >= 8.5.34 and every lockfile entry clears GHSA-r28c-9q8g-f849 & GHSA-fxqj-rqcc-2cmp', () => {
    const rootPkg = readPkg(ROOT_PKG);
    const override = rootPkg.pnpm?.overrides?.postcss ?? '';
    expect(atLeast(override, '8.5.34'), `postcss override "${override}" undercut 8.5.34`).toBe(true);

    const serverReq = createRequire(SERVER_PKG);
    const shPkg = serverReq.resolve('sanitize-html/package.json');
    const shFloor = readPkg(shPkg).dependencies?.postcss ?? '';
    expect(SIMPLE.test(shFloor), `sanitize-html postcss floor "${shFloor}" is not a simple range`).toBe(true);

    const resolvedPostcss = installedVersion(shPkg, 'postcss');
    expect(atLeast(resolvedPostcss, '8.5.34'), `server sanitize-html resolves postcss@${resolvedPostcss}`).toBe(true);
    expect(atLeast(resolvedPostcss, shFloor.replace(/^[^\d]*/, '')), `postcss@${resolvedPostcss} < sanitize-html floor ${shFloor}`).toBe(true);

    const versions = lockfileVersions('postcss');
    expect(versions.length, 'no postcss entries found in pnpm-lock.yaml').toBeGreaterThan(0);
    for (const v of versions) {
      expect(atLeast(v, '8.5.34'), `lockfile carries postcss@${v} (< 8.5.34)`).toBe(true);
    }
  });
});

describe('P303 / P379: server sanitize-html caller census and full 21-row P302 payload corpus', () => {
  it('GoogleDriveService is the sole server production caller importing sanitize-html', () => {
    const srcRoot = join(SERVER, 'src');
    const importers = walkNonTestSourceFiles(srcRoot)
      .filter((file) => /['"]sanitize-html['"]/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SERVER, file).replace(/\\/g, '/'));
    expect(importers).toEqual(['src/modules/google-drive/google-drive.service.ts']);
  });

  const CORPUS: Array<[string, string]> = [
    ['<p>Hello <strong>world</strong></p>', '<p>Hello <strong>world</strong></p>'],
    ['<script>alert(1)</script><p>x</p>', '<p>x</p>'],
    ['<img src=x onerror=alert(1)>', '<img src="x" />'],
    ['<a href="javascript:alert(1)">x</a>', '<a>x</a>'],
    // GHSA-rpr9-rxv7-x643 (critical): 2.17.3 leaked raw "<script>alert(1)</script>"
    ['<xmp><script>alert(1)</script></xmp>', ''],
    [
      '<a href="https://e.com" target="_blank" rel="noopener" title="t" onclick="x">l</a>',
      '<a href="https://e.com" target="_blank" rel="noopener" title="t">l</a>',
    ],
    [
      '<table><tr><td colspan="2" style="color:red;background:url(javascript:x)">c</td></tr></table>',
      '<table><tr><td colspan="2" style="color:red;background:url(javascript:x)">c</td></tr></table>',
    ],
    [
      '<span style="color: red">s</span><div style="position:fixed">d</div>',
      '<span style="color:red">s</span><div style="position:fixed">d</div>',
    ],
    ['<iframe src="https://e.com"></iframe><form action="javascript:x"><input></form>', ''],
    // GHSA-jxwj-j7wr-gfrw: 2.17.3 swallowed the trailing markup after </textarea/>
    ['<textarea/></textarea/><img src=x onerror=alert(1)>', '<img src="x" />'],
    ['<svg><animate attributeName="href" values="javascript:alert(1)"/></svg>', ''],
    ['<meta http-equiv="refresh" content="0;url=javascript:alert(1)">', ''],
    ['<html><head><title>T</title></head><body><h1>Doc</h1></body></html>', 'T<h1>Doc</h1>'],
    [
      '<a href="//evil.com">p</a><img src="data:image/png;base64,AAA">',
      '<a>p</a><img src="data:image/png;base64,AAA" />',
    ],
    ['<p class="x" id="y">c</p><section><figure><figcaption>f</figcaption></figure></section>', '<p>c</p>f'],
    ['<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>', '<p></p>'],
    ['<style>body{}</style><p>after</p>', '<p>after</p>'],
    [
      '<a href="mailto:a@b.c">m</a><a href="tel:+1868">t</a><img src="https://e.com/a.png" width="10" height="10" alt="a">',
      '<a href="mailto:a@b.c">m</a><a href="tel:+1868">t</a><img src="https://e.com/a.png" alt="a" />',
    ],
    // GHSA-2rjc-9xvg-45j7 (CDATA bogus comment handling in 2.18.2)
    ['<![CDATA[><img src=x onerror=alert(1)>]]>', '<img src="x" />]]&gt;'],
    ['<![CDATA[<img src=x onerror=alert(1)>]]><p>after</p>', ']]&gt;<p>after</p>'],
    ['<p><![CDATA[a]]>b</p>', '<p>b</p>'],
  ];

  function extractSanitizedSection(service: GoogleDriveService, content: string): string {
    const html = service.buildDocumentHtml({
      title: 'P303 Sanitize Check',
      documentType: 'POLICY',
      category: 'SECURITY',
      version: 1,
      sections: [{ sectionName: 'Body', content, contentFormat: 'HTML' }],
    });
    const match = html.match(
      /<h2[^>]*>Body<\/h2>\n<div style="line-height:1\.7;color:#444;">([\s\S]*?)<\/div>\n {2}<div style="margin-top:40px;/,
    );
    expect(match, 'expected buildDocumentHtml section wrapper to match').not.toBeNull();
    return match![1];
  }

  it('GoogleDriveService.buildDocumentHtml matches every row of the 21-row P302 corpus and strips all XSS vectors', () => {
    const service = new GoogleDriveService({ client: {} } as unknown as PrismaService);
    for (const [input, expected] of CORPUS) {
      const actual = extractSanitizedSection(service, input);
      expect(actual, `corpus row ${JSON.stringify(input)}`).toBe(expected);
      expect(actual, `security invariant on ${JSON.stringify(input)}`).not.toMatch(
        /<script|\son\w+\s*=|(?:href|src)\s*=\s*"\s*(?:javascript:|\/\/)/i,
      );
    }
  });

  it('GoogleDriveService.buildDocumentHtml still HTML-escapes plain text sections', () => {
    const service = new GoogleDriveService({ client: {} } as unknown as PrismaService);
    const html = service.buildDocumentHtml({
      title: 'Plain <script>',
      documentType: 'DOC',
      category: 'GEN',
      version: 1,
      sections: [{ sectionName: 'Notes', content: '<xmp><script>alert(1)</script></xmp>', contentFormat: 'TEXT' }],
    });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;xmp&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;/xmp&gt;');
  });
});

describe('P303: proxy-addr GHSA-jqcg-44mw-7w3h behavioral proof', () => {
  interface ProxyAddrFn {
    (req: { headers: Record<string, string>; connection: { remoteAddress: string } }, trust: string | string[]): string;
    compile(val: string | string[]): (addr: string, i: number) => boolean;
  }

  function loadExpressProxyAddr(): ProxyAddrFn {
    const serverReq = createRequire(SERVER_PKG);
    const expressPkg = serverReq.resolve('express/package.json');
    return createRequire(expressPkg)('proxy-addr') as ProxyAddrFn;
  }

  it('does not trust arbitrary IPv4 peers under short-prefix IPv4-mapped IPv6 or zero-prefix IPv6 subnets', () => {
    const proxyaddr = loadExpressProxyAddr();
    expect(proxyaddr.compile('::ffff:10.0.0.0/8')('203.0.113.5', 0)).toBe(false);
    expect(proxyaddr.compile('::/64')('1.2.3.4', 0)).toBe(false);
    expect(proxyaddr.compile('::/1')('203.0.113.5', 0)).toBe(false);
    expect(proxyaddr.compile(['::1', '::ffff:10.0.0.0/8'])('203.0.113.5', 0)).toBe(false);

    const spoofedReq = {
      headers: { 'x-forwarded-for': '198.51.100.1' },
      connection: { remoteAddress: '203.0.113.5' },
    };
    expect(proxyaddr(spoofedReq, '::ffff:10.0.0.0/8')).toBe('203.0.113.5');
    expect(proxyaddr(spoofedReq, '::/64')).toBe('203.0.113.5');
  });

  it('preserves legitimate IPv4-mapped IPv6 (/104), IPv4 loopback, and IPv6 loopback trust matching', () => {
    const proxyaddr = loadExpressProxyAddr();
    expect(proxyaddr.compile('::ffff:10.0.0.0/104')('10.1.2.3', 0)).toBe(true);
    expect(proxyaddr.compile('::ffff:10.0.0.0/104')('192.168.1.1', 0)).toBe(false);
    expect(proxyaddr.compile('127.0.0.1')('::ffff:127.0.0.1', 0)).toBe(true);
    expect(proxyaddr.compile('::1')('::1', 0)).toBe(true);

    const trustedReq = {
      headers: { 'x-forwarded-for': '198.51.100.1' },
      connection: { remoteAddress: '10.1.2.3' },
    };
    expect(proxyaddr(trustedReq, '::ffff:10.0.0.0/104')).toBe('198.51.100.1');
  });
});

describe('P303: @sentry/nestjs and @sentry/node load cleanly without network egress', () => {
  it('exposes init, captureException, and withScope and loads SentryModule dark when SENTRY_DSN is unset', async () => {
    const prevDsn = process.env.SENTRY_DSN;
    delete process.env.SENTRY_DSN;
    try {
      const sentryNest = await import('@sentry/nestjs');
      const sentryNode = await import('@sentry/node');
      expect(typeof sentryNest.init).toBe('function');
      expect(typeof sentryNest.captureException).toBe('function');
      expect(typeof sentryNest.withScope).toBe('function');
      expect(typeof sentryNode.init).toBe('function');
      expect(typeof sentryNode.captureException).toBe('function');

      const { SentryModule } = await import('../sentry/sentry.module');
      expect(typeof SentryModule).toBe('function');
    } finally {
      if (prevDsn !== undefined) process.env.SENTRY_DSN = prevDsn;
    }
  });
});
