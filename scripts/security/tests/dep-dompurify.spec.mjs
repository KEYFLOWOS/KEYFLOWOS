/**
 * V1-FU-DOMPURIFY-ADVISORY (D-331, D-332; the blocking dependency audit of P317b):
 * `pnpm audit --audit-level high` reports a high advisory for dompurify
 * `<3.5.0` (GHSA-hrxw-jjj6-2g2j: SAFE_FOR_TEMPLATES bypass through a nested
 * form element), patched in 3.5.0. It failed the Security Scan of PR #440 on
 * 2026-12-04 (job 144740913392), a docs-only head, so it fails every head.
 *
 * Path at main d4e188fa5, from the lockfile: dompurify 3.4.2, held there by the
 * root override `dompurify: ^3.4.0` and reached through isomorphic-dompurify
 * 3.12.0 (declared by apps/web, not imported at this head) and as an optional
 * dependency of jspdf 4.2.1 (loaded only by its html() path). The override's floor
 * moves to 3.5.0, as V1-FU-WS-ADVISORY moved ws.
 *
 * What it holds:
 *   1. every dompurify the lockfile resolves is >= 3.5.0;
 *   2. no dompurify comes from a tarball, file, link or git source (the reader
 *      cannot version those);
 *   3. every root override that applies to dompurify (bare, `dompurify@<range>`
 *      or `parent>dompurify`) admits nothing below 3.5.0, so lowering one fails
 *      here and not at the next lockfile regeneration.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const LOCK = readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8');
const FLOOR = [3, 5, 0];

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

/**
 * Keys of `name` in the packages and snapshots sections whose suffix is not a semver version (a tarball, file:,
 * link: or git source). The reader above cannot see their version, so the guard refuses them outright.
 */
function nonSemverKeys(name, lock = LOCK) {
  const start = lock.indexOf('\npackages:\n');
  assert.ok(start >= 0, 'pnpm-lock.yaml has a top-level packages: section');
  const esc = name.replace(/[/@.-]/g, (c) => `\\${c}`);
  const re = new RegExp(`^  '?${esc}@([^\\d\\s][^\\s']*?)'?:$`, 'gm');
  return [...new Set([...lock.slice(start).matchAll(re)].map((m) => m[1]))];
}

/** Every root override entry that applies to `name`: the bare key, a `name@<range>` key or a `parent>name` key. */
function overridesFor(name, pkg) {
  return Object.entries(pkg.pnpm?.overrides ?? {}).filter(
    ([k]) => k === name || k.startsWith(`${name}@`) || k.endsWith(`>${name}`) || k.includes(`>${name}@`),
  );
}

/** The versions in `versions` that the advisory covers (below 3.5.0, prereleases of 3.5.0 included). */
function vulnerable(versions) {
  return versions.filter((v) => {
    const order = cmp(nums(v), FLOOR);
    return order < 0 || (order === 0 && v.includes('-'));
  });
}

test('the reader finds dompurify in packages and snapshots keys only, and flags below 3.5.0 (negative control)', () => {
  const sample = [
    "lockfileVersion: '9.0'",
    'overrides:',
    '  dompurify: ^3.5.0',
    'packages:',
    '  dompurify@3.4.2:',
    '    resolution: {}',
    '  dompurify@3.5.1:',
    '    resolution: {}',
    '  isomorphic-dompurify@3.12.0:',
    '    resolution: {}',
    "  '@types/dompurify@3.0.5':",
    '    resolution: {}',
    'snapshots:',
    '  isomorphic-dompurify@3.12.0(@noble/hashes@1.8.0):',
    '    dependencies:',
    '      dompurify: 3.4.2',
  ].join('\n');
  assert.deepEqual(resolved('dompurify', sample), ['3.4.2', '3.5.1']);
  assert.deepEqual(vulnerable(['2.5.8', '3.4.2', '3.5.0-rc.1', '3.5.0', '3.5.1', '4.0.0']), ['2.5.8', '3.4.2', '3.5.0-rc.1']);
});

test('the lockfile resolves no dompurify below 3.5.0 (GHSA-hrxw-jjj6-2g2j)', () => {
  const versions = resolved('dompurify');
  assert.ok(versions.length > 0, 'dompurify is resolved (isomorphic-dompurify and jspdf depend on it)');
  const low = vulnerable(versions);
  assert.deepEqual(low, [], `dompurify below 3.5.0 still resolved: ${low.join(', ')}`);
});

test('the reader refuses dompurify keys from a non-registry source (negative control)', () => {
  const sample = [
    "lockfileVersion: '9.0'",
    'packages:',
    "  dompurify@https://codeload.example/cure53/DOMPurify/tar.gz/abc:",
    '    resolution: {}',
    '    version: 3.4.2',
    '  dompurify@file:vendor/dompurify:',
    '    resolution: {}',
    '  dompurify@3.5.1:',
    '    resolution: {}',
    '  isomorphic-dompurify@3.12.0:',
    '    resolution: {}',
  ].join('\n');
  assert.deepEqual(nonSemverKeys('dompurify', sample), ['https://codeload.example/cure53/DOMPurify/tar.gz/abc', 'file:vendor/dompurify']);
});

test('the lockfile holds no dompurify from a tarball, file, link or git source', () => {
  const odd = nonSemverKeys('dompurify');
  assert.deepEqual(odd, [], `dompurify resolved from a source the guard cannot version: ${odd.join(', ')}`);
});

test('the override reader finds every key that applies to dompurify (negative control)', () => {
  const pkg = { pnpm: { overrides: { dompurify: '^3.5.0', 'dompurify@<3.5.0': '3.4.2', 'jspdf>dompurify': '3.4.2', 'isomorphic-dompurify': '^3.12.0' } } };
  assert.deepEqual(overridesFor('dompurify', pkg).map(([k]) => k), ['dompurify', 'dompurify@<3.5.0', 'jspdf>dompurify']);
});

test('every root override that applies to dompurify admits nothing below 3.5.0', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const entries = overridesFor('dompurify', pkg);
  assert.ok(entries.some(([k]) => k === 'dompurify'), 'the bare dompurify override is present');
  for (const [key, declared] of entries) {
    assert.match(declared ?? '', /^\^\d+\.\d+\.\d+$/, `override ${key} is a caret range (found ${declared})`);
    assert.ok(cmp(nums(declared.slice(1)), FLOOR) >= 0, `override ${key}: ${declared} admits a version below 3.5.0`);
  }
});
