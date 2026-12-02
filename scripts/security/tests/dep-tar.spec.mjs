/**
 * V1-FU-TAR-ADVISORY (D-331; the blocking dependency audit of P317b):
 * `pnpm audit --audit-level high` reports 13 high advisories for tar
 * (node-tar) covering symlink containment, PAX header parsing and resource
 * exhaustion. They were published on 2026-12-02 and failed the Security Scan
 * of every head from then on. Eleven are patched in 8.0.0, one in 8.0.2
 * (GHSA-7c32-79xj-j3jp) and one in 7.5.24 (GHSA-ph3c-p786-j4rp); every 7.x
 * release is covered by at least one, so the floor is 8.0.2.
 *
 * Paths at main dd6fdb05a (2026-12-02), from the lockfile, both resolving tar
 * 7.5.21 through the root override `tar: ^7.5.19` (P303):
 *   apps/server > @e2b/code-interpreter > e2b > tar
 *   apps/server > @vercel/node > @vercel/nft > @mapbox/node-pre-gyp > tar
 * No workspace package declares tar directly, so the root override is the one
 * place the floor is held. It moves from ^7.5.19 to the 8.x line.
 *
 * What it holds:
 *   1. every tar the lockfile resolves is >= 8.0.2;
 *   2. the root override that keeps it there is present and its range starts
 *      at 8.0.2 or later, so removing or lowering it fails here and not at the
 *      next lockfile regeneration.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const LOCK = readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8');
const FLOOR = [8, 0, 2];

function cmp(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
function nums(v) {
  return v.split(/[-+]/)[0].split('.').map((n) => Number(n));
}

/** Every resolved version of `name` in the keys of `lock`'s packages and snapshots sections. */
function resolved(name, lock = LOCK) {
  const start = lock.indexOf('\npackages:\n');
  assert.ok(start >= 0, 'pnpm-lock.yaml has a top-level packages: section');
  const esc = name.replace(/[/@.-]/g, (c) => `\\${c}`);
  const re = new RegExp(`^  '?${esc}@(\\d+\\.\\d+\\.\\d+[^:('\\s]*)`, 'gm');
  return [...new Set([...lock.slice(start).matchAll(re)].map((m) => m[1]))];
}

/** The versions in `versions` below 8.0.2 (prereleases of 8.0.2 included). */
function vulnerable(versions) {
  return versions.filter((v) => {
    const order = cmp(nums(v), FLOOR);
    return order < 0 || (order === 0 && v.includes('-'));
  });
}

test('the reader finds tar in packages and snapshots keys only, and flags versions below 8.0.2 (negative control)', () => {
  const sample = [
    "lockfileVersion: '9.0'",
    'overrides:',
    '  tar: ^8.0.2',
    'packages:',
    '  tar@6.2.1:',
    '    resolution: {}',
    '  tar@7.5.21:',
    '    resolution: {}',
    '  tar@8.0.5:',
    '    resolution: {}',
    "  '@types/tar@6.1.13':",
    '    resolution: {}',
    '  tar-fs@3.1.1:',
    '    resolution: {}',
    '  tar-stream@3.1.7:',
    '    resolution: {}',
    'snapshots:',
    '  tar@7.5.21:',
    '    dependencies:',
    '      minipass: 7.1.3',
    '  e2b@2.35.1:',
    '    dependencies:',
    '      tar: 7.5.20',
  ].join('\n');
  assert.deepEqual(resolved('tar', sample), ['6.2.1', '7.5.21', '8.0.5']);
  assert.deepEqual(vulnerable(['6.2.1', '7.5.21', '8.0.5']), ['6.2.1', '7.5.21']);
  assert.deepEqual(vulnerable(['7.5.24', '8.0.0', '8.0.1', '8.0.2-rc.1', '8.0.2', '8.0.5', '9.0.0']), [
    '7.5.24',
    '8.0.0',
    '8.0.1',
    '8.0.2-rc.1',
  ]);
});

test('the lockfile resolves no tar below 8.0.2', () => {
  const versions = resolved('tar');
  assert.ok(versions.length > 0, 'tar is resolved (e2b and @mapbox/node-pre-gyp need it)');
  const low = vulnerable(versions);
  assert.deepEqual(low, [], `tar below 8.0.2 still resolved: ${low.join(', ')}`);
});

test('the root override holds tar at 8.0.2 or later', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const override = pkg.pnpm?.overrides?.tar;
  assert.match(override ?? '', /^\^8\.\d+\.\d+$/, `root pnpm.overrides.tar is a caret 8.x range (found ${override})`);
  assert.ok(cmp(nums(override.slice(1)), FLOOR) >= 0, `root pnpm.overrides.tar is ${override}, which admits a version below 8.0.2`);
});
