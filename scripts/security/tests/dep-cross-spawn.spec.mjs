/**
 * V1-FU-CROSS-SPAWN-ADVISORY (D-331, D-332; the blocking dependency audit of
 * P317b): `pnpm audit --audit-level high` reports a critical advisory for
 * cross-spawn `>=7.0.0 <7.1.0` (command injection on Windows when spawning
 * batch files), patched in 7.1.0.
 *
 * Paths at main 181616078 (2026-12-01): a single resolved version, cross-spawn
 * 7.0.6, under eslint, execa, foreground-child and istanbul-lib-processinfo
 * (development tooling) and under @modelcontextprotocol/sdk, a dependency of
 * apps/server. No workspace declares cross-spawn itself, so the floor is held
 * by a range-scoped root override, as P305a holds minimatch, picomatch and
 * brace-expansion. The range leaves any other major line alone.
 *
 * What it holds:
 *   1. every cross-spawn the lockfile resolves in the 7.x line is >= 7.1.0;
 *   2. the root override that keeps it there is present, so removing it fails
 *      here and not at the next lockfile regeneration.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

/** Every resolved version of `name` in the keys of `lock`'s packages and snapshots sections. */
function resolved(name, lock = LOCK) {
  const start = lock.indexOf('\npackages:\n');
  assert.ok(start >= 0, 'pnpm-lock.yaml has a top-level packages: section');
  const esc = name.replace(/[/@.-]/g, (c) => `\\${c}`);
  const re = new RegExp(`^  '?${esc}@(\\d+\\.\\d+\\.\\d+[^:('\\s]*)`, 'gm');
  return [...new Set([...lock.slice(start).matchAll(re)].map((m) => m[1]))];
}

/** The 7.x versions in `versions` that the advisory covers (below 7.1.0, prereleases of 7.1.0 included). */
function vulnerable(versions) {
  return versions.filter((v) => {
    const n = nums(v);
    if (n[0] !== 7) return false;
    const order = cmp(n, [7, 1, 0]);
    return order < 0 || (order === 0 && v.includes('-'));
  });
}

test('the reader finds cross-spawn in packages and snapshots keys only, and flags 7.0.x (negative control)', () => {
  const sample = [
    "lockfileVersion: '9.0'",
    'overrides:',
    '  cross-spawn@>=7.0.0 <7.1.0: ^7.1.0',
    'packages:',
    '  cross-spawn@7.0.6:',
    '    resolution: {}',
    '  cross-spawn@7.1.2:',
    '    resolution: {}',
    '  cross-spawn@8.0.0:',
    '    resolution: {}',
    '  cross-spawn-async@7.0.1:',
    '    resolution: {}',
    'snapshots:',
    '  cross-spawn@7.0.6:',
    '    dependencies:',
    '      which: 2.0.2',
    '  execa@8.0.1:',
    '    dependencies:',
    '      cross-spawn: 7.0.3',
  ].join('\n');
  assert.deepEqual(resolved('cross-spawn', sample), ['7.0.6', '7.1.2', '8.0.0']);
  assert.deepEqual(vulnerable(['7.0.6', '7.1.2', '8.0.0']), ['7.0.6']);
  assert.deepEqual(vulnerable(['7.0.0', '7.0.99', '7.1.0-rc.1', '7.1.0', '7.1.1', '6.0.6']), [
    '7.0.0',
    '7.0.99',
    '7.1.0-rc.1',
  ]);
});

test('the lockfile resolves no cross-spawn 7.x below 7.1.0', () => {
  const versions = resolved('cross-spawn');
  assert.ok(versions.length > 0, 'cross-spawn is resolved (eslint and execa need it)');
  const low = vulnerable(versions);
  assert.deepEqual(low, [], `cross-spawn 7.x below 7.1.0 still resolved: ${low.join(', ')}`);
});

test('the root override that raises cross-spawn 7.0.x stays', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.pnpm?.overrides?.['cross-spawn@>=7.0.0 <7.1.0'], '^7.1.0');
});
