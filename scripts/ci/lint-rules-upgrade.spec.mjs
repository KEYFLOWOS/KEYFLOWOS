// P309 (FU-LINT-RULES-UPGRADE, D-331): `eslint-config-next` MUST stay at
// >= 16.4.6 (bringing `eslint-plugin-react-hooks` >= 7.1.1) and the web
// ESLint config MUST NOT disable or weaken the React 19 / Next 16 rules.
//
// This spec pins:
//   1. `apps/web/package.json` `devDependencies["eslint-config-next"]` has a
//      minimum semver >= 16.4.6 (rejects `^16.2.4` and older).
//   2. `pnpm-lock.yaml` resolves `eslint-config-next` at >= 16.4.6 AND
//      `eslint-plugin-react-hooks` at >= 7.1.1.
//   3. `apps/web/eslint.config.mjs` does NOT disable or weaken any of the
//      React 19 compiler-aware hook rules or `@next/next/no-location-assign-relative-destination`
//      outside the Playwright e2e config block.
//   4. Negative control: older versions (`^16.2.4`, `6.1.0`, `7.0.1`) and
//      disabled/weakened rule overrides are rejected by the validators.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WEB_PKG_PATH = path.join(ROOT, 'apps', 'web', 'package.json');
const LOCKFILE_PATH = path.join(ROOT, 'pnpm-lock.yaml');
const ESLINT_CONFIG_PATH = path.join(ROOT, 'apps', 'web', 'eslint.config.mjs');

export const MIN_ESLINT_CONFIG_NEXT = [16, 4, 6];
export const MIN_REACT_HOOKS_PLUGIN = [7, 1, 1];

export const PROTECTED_RULES = Object.freeze([
  'react-hooks/set-state-in-effect',
  'react-hooks/refs',
  'react-hooks/purity',
  'react-hooks/static-components',
  'react-hooks/immutability',
  'react-hooks/preserve-manual-memoization',
  '@next/next/no-location-assign-relative-destination',
]);

/**
 * Parse a single semver pin/range specifier (optionally prefixed with `^`, `~`,
 * `=`, `>=`, with optional prerelease/build metadata) into
 * `[major, minor, patch, prerelease]`.
 * Returns `null` for loose wildcards (`*`, `latest`, `x`) or compound ranges
 * (`||`, whitespace-separated comparators, hyphen ranges).
 */
export function parseSemverFloor(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match =
    /^(?:\^|~|>=|=)?\s*(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
      trimmed,
    );
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3]), match[4] ?? null];
}

export function compareSemver(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  const aPre = a[3] ?? null;
  const bPre = b[3] ?? null;
  if (aPre === bPre) return 0;
  if (aPre === null) return 1;
  if (bPre === null) return -1;
  const aParts = aPre.split('.');
  const bParts = bPre.split('.');
  const len = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < len; i += 1) {
    if (i >= aParts.length) return -1;
    if (i >= bParts.length) return 1;
    const aNum = /^\d+$/.test(aParts[i]);
    const bNum = /^\d+$/.test(bParts[i]);
    if (aNum && bNum) {
      const diff = Number(aParts[i]) - Number(bParts[i]);
      if (diff !== 0) return diff;
    } else if (aNum !== bNum) {
      return aNum ? -1 : 1;
    } else if (aParts[i] !== bParts[i]) {
      return aParts[i] < bParts[i] ? -1 : 1;
    }
  }
  return 0;
}

export function validateWebPackageJson(pkg) {
  const problems = [];
  const raw = pkg?.devDependencies?.['eslint-config-next'];
  if (typeof raw !== 'string') {
    problems.push('apps/web/package.json devDependencies["eslint-config-next"] is missing');
    return problems;
  }
  const parsed = parseSemverFloor(raw);
  if (!parsed) {
    problems.push(`apps/web/package.json eslint-config-next specifier "${raw}" is not a valid semver pin/range`);
    return problems;
  }
  if (compareSemver(parsed, MIN_ESLINT_CONFIG_NEXT) < 0) {
    const versionStr = `${parsed.slice(0, 3).join('.')}${parsed[3] ? `-${parsed[3]}` : ''}`;
    problems.push(
      `apps/web/package.json eslint-config-next "${raw}" (${versionStr}) is older than ${MIN_ESLINT_CONFIG_NEXT.join('.')}`,
    );
  }
  return problems;
}

/**
 * Extract resolved package versions from `pnpm-lock.yaml` `packages:` entries
 * (`  <pkgName>@<version>:`).
 */
export function extractLockfileVersions(lockfileText, pkgName) {
  const escaped = pkgName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const versions = new Set();
  const pkgEntryRe = new RegExp(`^  ['"]?${escaped}@([^:'"\\s(]+)(?:\\([^)]*\\))?['"]?:`, 'gm');
  let m;
  while ((m = pkgEntryRe.exec(lockfileText)) !== null) {
    versions.add(m[1]);
  }
  return [...versions].sort();
}

export function validateLockfile(lockfileText) {
  const problems = [];

  const nextVersions = extractLockfileVersions(lockfileText, 'eslint-config-next');
  if (nextVersions.length === 0) {
    problems.push('pnpm-lock.yaml has no resolved eslint-config-next entry');
  } else {
    for (const ver of nextVersions) {
      const parsed = parseSemverFloor(ver);
      if (!parsed || compareSemver(parsed, MIN_ESLINT_CONFIG_NEXT) < 0) {
        problems.push(
          `pnpm-lock.yaml resolves eslint-config-next@${ver}, below minimum ${MIN_ESLINT_CONFIG_NEXT.join('.')}`,
        );
      }
    }
  }

  const hooksVersions = extractLockfileVersions(lockfileText, 'eslint-plugin-react-hooks');
  if (hooksVersions.length === 0) {
    problems.push('pnpm-lock.yaml has no resolved eslint-plugin-react-hooks entry');
  } else {
    for (const ver of hooksVersions) {
      const parsed = parseSemverFloor(ver);
      if (!parsed || compareSemver(parsed, MIN_REACT_HOOKS_PLUGIN) < 0) {
        problems.push(
          `pnpm-lock.yaml resolves eslint-plugin-react-hooks@${ver}, below minimum ${MIN_REACT_HOOKS_PLUGIN.join('.')}`,
        );
      }
    }
  }

  return problems;
}

/** Strip JS single-line and block comments while keeping string literals intact. */
function stripJsComments(source) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < source.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Remove top-level config object literals scoped solely to e2e files
 * (e.g. `files: ["e2e/...", "playwright.config.ts"]`) so non-e2e rules are
 * checked cleanly.
 */
function stripE2eConfigBlocks(code) {
  const blocks = [];
  let i = 0;
  while (i < code.length) {
    if (code[i] === '{') {
      const start = i;
      let depth = 0;
      let quote = null;
      while (i < code.length) {
        const ch = code[i];
        if (quote) {
          if (ch === '\\') {
            i += 2;
            continue;
          }
          if (ch === quote) quote = null;
          i += 1;
          continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') {
          quote = ch;
        } else if (ch === '{') {
          depth += 1;
        } else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            break;
          }
        }
        i += 1;
      }
      const chunk = code.slice(start, i);
      const filesMatch = /\bfiles\s*:\s*\[([^\]]*)\]/.exec(chunk);
      if (filesMatch) {
        const entries = [...filesMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
        const isE2eOnly =
          entries.length > 0 &&
          entries.every((e) => e.startsWith('e2e/') || e === 'playwright.config.ts');
        if (isE2eOnly) {
          blocks.push([start, i]);
        }
      }
      continue;
    }
    i += 1;
  }

  let result = '';
  let cursor = 0;
  for (const [start, end] of blocks) {
    result += code.slice(cursor, start);
    cursor = end;
  }
  result += code.slice(cursor);
  return result;
}

export function validateEslintConfig(eslintConfigSource) {
  const problems = [];
  const stripped = stripE2eConfigBlocks(stripJsComments(eslintConfigSource));

  for (const rule of PROTECTED_RULES) {
    const escaped = rule.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const ruleRe = new RegExp(
      `['"]${escaped}['"]\\s*:\\s*(?:\\[\\s*)?(['"](?:off|warn)['"]|\\b[01]\\b)`,
      'g',
    );
    const match = ruleRe.exec(stripped);
    if (match) {
      problems.push(`apps/web/eslint.config.mjs weakens/disables "${rule}" via ${match[1]}`);
    }
  }

  return problems;
}

describe('P309 (FU-LINT-RULES-UPGRADE): eslint-config-next >= 16.4.6 and react-hooks v7.1.1 rules', () => {
  it('P309-1: apps/web/package.json pins eslint-config-next at >= 16.4.6', () => {
    const pkg = JSON.parse(fs.readFileSync(WEB_PKG_PATH, 'utf8'));
    const problems = validateWebPackageJson(pkg);
    assert.deepEqual(problems, [], problems.join('\n'));
  });

  it('P309-2: pnpm-lock.yaml resolves eslint-config-next >= 16.4.6 and eslint-plugin-react-hooks >= 7.1.1', () => {
    const lockfile = fs.readFileSync(LOCKFILE_PATH, 'utf8');
    const problems = validateLockfile(lockfile);
    assert.deepEqual(problems, [], problems.join('\n'));
  });

  it('P309-3: apps/web/eslint.config.mjs does not disable or weaken protected React 19 / Next 16 rules', () => {
    const configSource = fs.readFileSync(ESLINT_CONFIG_PATH, 'utf8');
    const problems = validateEslintConfig(configSource);
    assert.deepEqual(problems, [], problems.join('\n'));
  });

  it('P309-4: negative controls reject older package/lockfile versions and disabled rules', () => {
    const oldPkgProblems = validateWebPackageJson({
      devDependencies: { 'eslint-config-next': '^16.2.4' },
    });
    assert.ok(oldPkgProblems.length > 0, 'expected ^16.2.4 to fail package.json validation');

    const oldLockfile = [
      'packages:',
      '  eslint-config-next@16.2.4:',
      '    resolution: {integrity: sha512-stub}',
      '  eslint-plugin-react-hooks@6.1.0:',
      '    resolution: {integrity: sha512-stub}',
    ].join('\n');
    const oldLockProblems = validateLockfile(oldLockfile);
    assert.equal(oldLockProblems.length, 2, `expected 2 lockfile failures, got: ${oldLockProblems.join('; ')}`);

    const hooks701Lockfile = [
      'packages:',
      '  eslint-config-next@16.4.6:',
      '    resolution: {integrity: sha512-stub}',
      '  eslint-plugin-react-hooks@7.0.1:',
      '    resolution: {integrity: sha512-stub}',
    ].join('\n');
    const hooks701Problems = validateLockfile(hooks701Lockfile);
    assert.equal(hooks701Problems.length, 1, 'expected eslint-plugin-react-hooks@7.0.1 to fail');

    const compoundRangeProblems = validateWebPackageJson({
      devDependencies: { 'eslint-config-next': '^16.4.6 || ^15.0.0' },
    });
    assert.ok(
      compoundRangeProblems.length > 0,
      'expected compound range "^16.4.6 || ^15.0.0" to fail package.json validation',
    );
    assert.equal(parseSemverFloor('>=16.4.6 <17.0.0'), null, 'expected whitespace range to be rejected');
    assert.equal(parseSemverFloor('16.4.6 - 17.0.0'), null, 'expected hyphen range to be rejected');

    const prereleasePkgProblems = validateWebPackageJson({
      devDependencies: { 'eslint-config-next': '16.4.6-canary.0' },
    });
    assert.ok(
      prereleasePkgProblems.length > 0,
      'expected prerelease "16.4.6-canary.0" to fail package.json validation',
    );

    const prereleaseLockfile = [
      'packages:',
      '  eslint-config-next@16.4.6-canary.0:',
      '    resolution: {integrity: sha512-stub}',
      '  eslint-plugin-react-hooks@7.1.1-rc.1:',
      '    resolution: {integrity: sha512-stub}',
    ].join('\n');
    const prereleaseLockProblems = validateLockfile(prereleaseLockfile);
    assert.equal(
      prereleaseLockProblems.length,
      2,
      `expected 2 prerelease lockfile failures, got: ${prereleaseLockProblems.join('; ')}`,
    );

    const disabledRuleConfig = `
      export default [
        {
          rules: {
            "react-hooks/set-state-in-effect": "off",
            "react-hooks/refs": 0,
            "@next/next/no-location-assign-relative-destination": ["warn"],
          },
        },
      ];
    `;
    const configProblems = validateEslintConfig(disabledRuleConfig);
    assert.equal(
      configProblems.length,
      3,
      `expected 3 disabled/weakened rule failures, got: ${configProblems.join('; ')}`,
    );
  });
});
