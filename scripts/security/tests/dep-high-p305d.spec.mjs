/**
 * P305d DEP-HIGH-TRIAGE, part d (D-331, D-332; owner ruling Option A, #273
 * 7257301298 and 7266138070): the last two HIGH advisories `pnpm audit`
 * reported at main dd1be01c1 (2026-11-30) are closed in the lockfile, and the
 * zod one is closed in the code that runs, not only in the version number.
 *
 * - zod <4.6.6, GHSA-mrhx-c7xc-m3w5: a collection schema with a size bound
 *   (`.max()`, `.length()`) validated every element of an oversized input and
 *   kept one issue per failing element, so one large request could exhaust
 *   memory. 4.6.6 stops at the size check with a single `too_big` issue.
 *   Paths at dd1be01c1: every workspace (`^3.24`/`^3.25`, resolved 3.25.76) and
 *   `@vercel/node 5.7 > @vercel/build-utils 13.21 > @vercel/python-analysis
 *   0.11.1 > zod 3.22.4`.
 * - deepmerge-ts <8.0.0, GHSA-ggr8-5vv4-36mx: unbounded recursion on cyclic
 *   object graphs. Path: `prisma 6.19 > @prisma/config 6.19 > deepmerge-ts 7.1.5`.
 *
 * zod 4 still ships the v3 implementation under `zod/v3`. That copy keeps the
 * per-element behaviour (at 4.6.7, `z.array(z.number()).max(10)` given 200 000
 * strings still returns 200 001 issues), so importing it would clear the audit
 * and leave the advisory open. The last test below refuses that import.
 *
 * The behaviour itself is pinned in each workspace's own suite, against the
 * zod that workspace resolves: packages/api `src/lib/zod-collection-cap-p305d.spec.ts`,
 * apps/server `src/modules/site/presence/presence-zod4-p305d.spec.ts`, apps/web
 * `src/app/app/commerce/hooks/__tests__/use-products-zod4-p305d.test.tsx`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const LOCK = readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8');

function cmp(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
function nums(v) {
  return v.split(/[-+]/)[0].split('.').map((n) => Number(n));
}

/** Every resolved version of `name` in the lockfile's packages/snapshots keys. */
function resolved(name) {
  const esc = name.replace(/[/@.-]/g, (c) => `\\${c}`);
  const re = new RegExp(`^  '?${esc}@(\\d+\\.\\d+\\.\\d+[^:('\\s]*)`, 'gm');
  return [...new Set([...LOCK.matchAll(re)].map((m) => m[1]))];
}

test('the lockfile resolves no zod below 4.6.6 (GHSA-mrhx-c7xc-m3w5)', () => {
  const versions = resolved('zod');
  assert.ok(versions.length > 0, 'zod is resolved somewhere');
  const low = versions.filter((v) => cmp(nums(v), [4, 6, 6]) < 0);
  assert.deepEqual(low, [], `zod below 4.6.6 still resolved: ${low.join(', ')}`);
});

test('the lockfile resolves no deepmerge-ts below 8.0.0 (GHSA-ggr8-5vv4-36mx)', () => {
  const versions = resolved('deepmerge-ts');
  assert.ok(versions.length > 0, 'deepmerge-ts is resolved (prisma config needs it)');
  const low = versions.filter((v) => cmp(nums(v), [8, 0, 0]) < 0);
  assert.deepEqual(low, [], `deepmerge-ts below 8.0.0 still resolved: ${low.join(', ')}`);
});

test('every workspace that declares zod asks for >=4.6.6 itself, not through an override alone', () => {
  for (const ws of ['packages/api', 'apps/server', 'apps/web', 'apps/voice-agent']) {
    const pkg = JSON.parse(readFileSync(join(ROOT, ws, 'package.json'), 'utf8'));
    const spec = pkg.dependencies?.zod ?? pkg.devDependencies?.zod;
    assert.ok(spec, `${ws} declares zod`);
    const m = /^\^?(\d+\.\d+\.\d+)$/.exec(spec);
    assert.ok(m, `${ws} zod specifier is a simple ^x.y.z floor: ${spec}`);
    assert.ok(cmp(nums(m[1]), [4, 6, 6]) >= 0, `${ws} zod floor ${spec} is below 4.6.6`);
  }
});

function* sources(dir) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === '.next' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* sources(p);
    else if (/\.(c|m)?[jt]sx?$/.test(name)) yield p;
  }
}

test('no source imports the frozen v3 copy (`zod/v3`), which keeps the advisory behaviour', () => {
  const hits = [];
  const roots = ['apps', 'packages'].flatMap((d) => readdirSync(join(ROOT, d)).map((w) => join(ROOT, d, w)))
    .filter((p) => statSync(p).isDirectory());
  for (const ws of roots) {
    for (const f of sources(ws)) {
      if (/['"]zod\/v3['"]/.test(readFileSync(f, 'utf8'))) {
        hits.push(relative(ROOT, f));
      }
    }
  }
  assert.deepEqual(hits, []);
});

test('the root smol-toml override stays (P305a floor; its only path left the graph in P305d)', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.pnpm?.overrides?.['smol-toml'], '^1.7.1');
});
