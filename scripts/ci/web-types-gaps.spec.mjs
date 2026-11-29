import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// P296 (FG-WEB-TYPES-GAPS, D-331):
// Previously:
//   1. `apps/web/tsconfig.json` listed `".next"` in `exclude`, which in
//      TypeScript overrides `include: [".next/types/**/*.ts"]` and silently
//      dropped Next.js generated route types from `tsc --noEmit`.
//   2. `apps/web/tsconfig.json` excluded `"e2e/**"` and `"playwright.config.ts"`.
//   3. `apps/web/eslint.config.mjs` put `"e2e/**"` and `"playwright.config.ts"`
//      in `globalIgnores` with the false claim that Playwright lints and
//      type-checks them separately.
//   4. `.github/workflows/ci-cd.yml` verified `next-env.d.ts` after
//      `next typegen` but did not verify that `.next/types` was emitted.
//
// This pre-install contract test (node:* builtins only) pins all four
// invariants so neither `.next/types` nor `e2e/**` / `playwright.config.ts`
// can silently fall out of web type-checking or web linting again.

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const WEB_TSCONFIG_PATH = path.join(REPO_ROOT, 'apps/web/tsconfig.json');
const WEB_ESLINT_PATH = path.join(REPO_ROOT, 'apps/web/eslint.config.mjs');
const WEB_E2E_DIR = path.join(REPO_ROOT, 'apps/web/e2e');
const WEB_PLAYWRIGHT_CFG = path.join(REPO_ROOT, 'apps/web/playwright.config.ts');
const CI_WORKFLOW_PATH = path.join(REPO_ROOT, '.github/workflows/ci-cd.yml');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function collectTsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTsFiles(full));
    else if (/\.(ts|tsx|mts)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function extractGlobalIgnoresBlock(src) {
  const match = src.match(/globalIgnores\s*\(\s*\[([\s\S]*?)\]\s*\)/);
  assert.ok(match, 'apps/web/eslint.config.mjs must define a globalIgnores([...]) call');
  return match[1];
}

function extractQuotedStrings(block) {
  const strings = [];
  for (const m of block.matchAll(/["'`]([^"'`]+)["'`]/g)) {
    strings.push(m[1]);
  }
  return strings;
}

function extractJobBlock(yml, jobId) {
  const lines = yml.split(/\r?\n/);
  const startRe = new RegExp(`^  ${jobId}:\\s*$`);
  const start = lines.findIndex((l) => startRe.test(l));
  assert.notEqual(start, -1, `ci-cd.yml must define job '${jobId}'`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^  [a-zA-Z0-9_-]+:\s*$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

describe('P296 (FG-WEB-TYPES-GAPS): web .next/types and e2e are type-checked and linted in gating CI', () => {
  it('P296-1: apps/web/tsconfig.json includes .next/types and does NOT exclude .next', () => {
    const tsconfig = readJson(WEB_TSCONFIG_PATH);
    const include = Array.isArray(tsconfig.include) ? tsconfig.include : [];
    const exclude = Array.isArray(tsconfig.exclude) ? tsconfig.exclude : [];

    assert.ok(
      include.includes('next-env.d.ts'),
      'apps/web/tsconfig.json include must contain "next-env.d.ts"',
    );
    assert.ok(
      include.includes('.next/types/**/*.ts'),
      'apps/web/tsconfig.json include must contain ".next/types/**/*.ts"',
    );

    const forbiddenNextExcludes = new Set([
      '.next',
      '.next/',
      '.next/*',
      '.next/**',
      '.next/types',
      '.next/types/',
      '.next/types/**',
      './.next',
      './.next/**',
    ]);
    for (const entry of exclude) {
      assert.equal(
        forbiddenNextExcludes.has(entry),
        false,
        `apps/web/tsconfig.json exclude must not contain "${entry}" (TypeScript exclude overrides include and drops .next/types)`,
      );
    }
  });

  it('P296-2: apps/web/tsconfig.json does NOT exclude e2e/** or playwright.config.ts', () => {
    assert.ok(fs.existsSync(WEB_PLAYWRIGHT_CFG), 'apps/web/playwright.config.ts must exist');
    const e2eTsFiles = collectTsFiles(WEB_E2E_DIR);
    assert.ok(e2eTsFiles.length > 0, 'apps/web/e2e must contain TypeScript spec files');

    const tsconfig = readJson(WEB_TSCONFIG_PATH);
    const include = Array.isArray(tsconfig.include) ? tsconfig.include : [];
    const exclude = Array.isArray(tsconfig.exclude) ? tsconfig.exclude : [];

    assert.ok(
      include.includes('**/*.ts'),
      'apps/web/tsconfig.json include must cover "**/*.ts" so e2e/** and playwright.config.ts are included',
    );

    const forbiddenE2eExcludes = new Set([
      'e2e',
      'e2e/',
      'e2e/*',
      'e2e/**',
      './e2e',
      './e2e/**',
      'playwright.config.ts',
      './playwright.config.ts',
    ]);
    for (const entry of exclude) {
      assert.equal(
        forbiddenE2eExcludes.has(entry),
        false,
        `apps/web/tsconfig.json exclude must not drop Playwright files ("${entry}")`,
      );
    }
  });

  it('P296-3: apps/web/eslint.config.mjs lints e2e/** and playwright.config.ts without the false Playwright comment or TS-rule bypasses', () => {
    const src = fs.readFileSync(WEB_ESLINT_PATH, 'utf8');

    assert.doesNotMatch(
      src,
      /linted\/typechecked separately by Playwright/i,
      'apps/web/eslint.config.mjs must remove the false claim that Playwright lints/typechecks e2e separately',
    );

    const globalIgnoresBlock = extractGlobalIgnoresBlock(src);
    const ignoredPatterns = extractQuotedStrings(globalIgnoresBlock);
    for (const pat of ignoredPatterns) {
      assert.equal(
        /^(?:\.\/)?(?:e2e(?:\/.*)?|playwright\.config\.ts)$/.test(pat),
        false,
        `apps/web/eslint.config.mjs globalIgnores must not ignore "${pat}"`,
      );
    }

    // Ensure no secondary `ignores: [...]` block silently re-ignores e2e/** or playwright.config.ts.
    for (const m of src.matchAll(/\bignores\s*:\s*\[([\s\S]*?)\]/g)) {
      for (const pat of extractQuotedStrings(m[1])) {
        assert.equal(
          /^(?:\.\/)?(?:e2e(?:\/.*)?|playwright\.config\.ts)$/.test(pat),
          false,
          `apps/web/eslint.config.mjs ignores block must not ignore "${pat}"`,
        );
      }
    }

    // Ensure TypeScript correctness rules are not turned off for e2e.
    assert.doesNotMatch(
      src,
      /["']@typescript-eslint\/no-explicit-any["']\s*:\s*(?:["']off["']|0)\b/,
      'apps/web/eslint.config.mjs must keep @typescript-eslint/no-explicit-any enforced',
    );
    assert.doesNotMatch(
      src,
      /["']@typescript-eslint\/no-require-imports["']\s*:\s*(?:["']off["']|0)\b/,
      'apps/web/eslint.config.mjs must keep @typescript-eslint/no-require-imports enforced',
    );
  });

  it('P296-4: ci-cd.yml gates .next/types generation + web typecheck, web lint, and registers this contract spec', () => {
    const yml = fs.readFileSync(CI_WORKFLOW_PATH, 'utf8');

    const typecheckJob = extractJobBlock(yml, 'lint-and-typecheck');
    assert.match(
      typecheckJob,
      /scripts\/ci\/web-types-gaps\.spec\.mjs/,
      'Type Check job must run scripts/ci/web-types-gaps.spec.mjs in "Check every script spec runs in CI"',
    );
    assert.match(
      typecheckJob,
      /pnpm\s+--filter\s+web\s+exec\s+next\s+typegen/,
      'Type Check job must run `next typegen` before `tsc --noEmit`',
    );
    assert.match(
      typecheckJob,
      /apps\/web\/\.next\/types/,
      'Type Check job must verify apps/web/.next/types was emitted before running tsc --noEmit',
    );
    assert.match(
      typecheckJob,
      /cd\s+apps\/web\s+&&\s+npx\s+tsc\s+--noEmit/,
      'Type Check job must run `tsc --noEmit` in apps/web',
    );

    const lintJob = extractJobBlock(yml, 'lint');
    assert.match(
      lintJob,
      /pnpm\s+--filter\s+web\s+lint\s+--max-warnings\s+\d+/,
      'Lint job must run `pnpm --filter web lint --max-warnings <N>`',
    );
  });
});
