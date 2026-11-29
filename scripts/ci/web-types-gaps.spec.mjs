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
// invariants and verifies negative controls so neither `.next/types` nor
// `e2e/**` / `playwright.config.ts` can silently fall out of web type-checking
// or web linting again.

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const WEB_TSCONFIG_PATH = path.join(REPO_ROOT, 'apps/web/tsconfig.json');
const WEB_ESLINT_PATH = path.join(REPO_ROOT, 'apps/web/eslint.config.mjs');
const WEB_E2E_DIR = path.join(REPO_ROOT, 'apps/web/e2e');
const WEB_PLAYWRIGHT_CFG = path.join(REPO_ROOT, 'apps/web/playwright.config.ts');
const CI_WORKFLOW_PATH = path.join(REPO_ROOT, '.github/workflows/ci-cd.yml');

const NEXT_TYPES_EXCLUDE_RE = /^(?:\*\*\/|\.\/)*\.next(?:\/(?:types(?:\/.*)?|\*\*|\*)?)?$/;
const E2E_EXCLUDE_RE = /^(?:\*\*\/|\.\/)*(?:e2e(?:\/.*)?|playwright\.config\.ts)$/;

const PROTECTED_ESLINT_RULES = [
  '@typescript-eslint/no-explicit-any',
  '@typescript-eslint/no-require-imports',
  'prefer-const',
  '@typescript-eslint/no-unused-vars',
  'unused-imports/no-unused-imports',
];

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

/**
 * Strip `//` and `/* ... *\/` comments from JS/ESM source while preserving
 * string literals intact so apostrophes in comments cannot desync parsing.
 */
function stripJsComments(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < src.length) {
        const c = src[i];
        out += c;
        i += 1;
        if (c === '\\' && i < src.length) {
          out += src[i];
          i += 1;
        } else if (c === quote) {
          break;
        }
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < src.length && src[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Strip YAML comment lines and unquoted inline `#` comments from a YAML block.
 */
function stripYamlComments(block) {
  return block
    .split(/\r?\n/)
    .map((line) => {
      let inSingle = false;
      let inDouble = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === "'" && !inDouble) {
          inSingle = !inSingle;
        } else if (ch === '"' && !inSingle && line[i - 1] !== '\\') {
          inDouble = !inDouble;
        } else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1]))) {
          return line.slice(0, i);
        }
      }
      return line;
    })
    .filter((line) => line.trim().length > 0)
    .join('\n');
}

function extractQuotedStrings(block) {
  const strings = [];
  for (const m of block.matchAll(/(["'`])((?:\\.|(?!\1)[\s\S])*)\1/g)) {
    strings.push(m[2]);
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

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function validateWebTsconfigNextTypes(tsconfig) {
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

  for (const entry of exclude) {
    assert.equal(
      typeof entry === 'string' && NEXT_TYPES_EXCLUDE_RE.test(entry.trim()),
      false,
      `apps/web/tsconfig.json exclude must not contain "${entry}" (TypeScript exclude overrides include and drops .next/types)`,
    );
  }
}

export function validateWebTsconfigE2e(tsconfig) {
  const include = Array.isArray(tsconfig.include) ? tsconfig.include : [];
  const exclude = Array.isArray(tsconfig.exclude) ? tsconfig.exclude : [];

  assert.ok(
    include.includes('**/*.ts'),
    'apps/web/tsconfig.json include must cover "**/*.ts" so e2e/** and playwright.config.ts are included',
  );

  for (const entry of exclude) {
    assert.equal(
      typeof entry === 'string' && E2E_EXCLUDE_RE.test(entry.trim()),
      false,
      `apps/web/tsconfig.json exclude must not drop Playwright files ("${entry}")`,
    );
  }
}

export function validateWebEslintConfig(rawSrc) {
  assert.doesNotMatch(
    rawSrc,
    /linted\/typechecked separately by Playwright/i,
    'apps/web/eslint.config.mjs must remove the false claim that Playwright lints/typechecks e2e separately',
  );

  const src = stripJsComments(rawSrc);

  // Inspect ALL globalIgnores([...]) calls (not only the first).
  const globalIgnoresMatches = [...src.matchAll(/globalIgnores\s*\(\s*\[([\s\S]*?)\]\s*\)/g)];
  assert.ok(
    globalIgnoresMatches.length >= 1,
    'apps/web/eslint.config.mjs must define at least one globalIgnores([...]) call',
  );
  for (const match of globalIgnoresMatches) {
    for (const pat of extractQuotedStrings(match[1])) {
      assert.equal(
        E2E_EXCLUDE_RE.test(pat.trim()),
        false,
        `apps/web/eslint.config.mjs globalIgnores must not ignore "${pat}"`,
      );
    }
  }

  // Ensure no secondary `ignores: [...]` block silently re-ignores e2e/** or playwright.config.ts.
  for (const m of src.matchAll(/\bignores\s*:\s*\[([\s\S]*?)\]/g)) {
    for (const pat of extractQuotedStrings(m[1])) {
      assert.equal(
        E2E_EXCLUDE_RE.test(pat.trim()),
        false,
        `apps/web/eslint.config.mjs ignores block must not ignore "${pat}"`,
      );
    }
  }

  // Ensure protected TypeScript/JS correctness rules are never turned off
  // (scalar "off"/0 or array ["off", ...]/[0, ...]).
  for (const rule of PROTECTED_ESLINT_RULES) {
    const rulePattern = new RegExp(
      `["']${escapeRegExp(rule)}["']\\s*:\\s*(?:(?:["']off["']|0)(?!\\d)|\\[\\s*(?:["']off["']|0)(?!\\d))`,
    );
    assert.doesNotMatch(
      src,
      rulePattern,
      `apps/web/eslint.config.mjs must keep ${rule} enforced`,
    );
  }
}

export function validateCiWorkflow(yml) {
  const typecheckJob = stripYamlComments(extractJobBlock(yml, 'lint-and-typecheck'));
  assert.doesNotMatch(
    typecheckJob,
    /^\s*(?:-\s+)?continue-on-error\s*:\s*true\b/m,
    'Type Check job must not use continue-on-error: true',
  );
  assert.match(
    typecheckJob,
    /scripts\/ci\/web-types-gaps\.spec\.mjs/,
    'Type Check job must run scripts/ci/web-types-gaps.spec.mjs in "Check every script spec runs in CI"',
  );

  const typegenMatch = typecheckJob.match(/pnpm\s+--filter\s+web\s+exec\s+next\s+typegen[^\n]*/);
  assert.ok(typegenMatch, 'Type Check job must run `next typegen` before `tsc --noEmit`');
  assert.doesNotMatch(
    typegenMatch[0],
    /\|\|\s*(?:true|:)\b/,
    'next typegen must not mask failure with || true',
  );

  const typesGuardMatch = typecheckJob.match(/[^\n]*apps\/web\/\.next\/types[^\n]*/);
  assert.ok(
    typesGuardMatch,
    'Type Check job must verify apps/web/.next/types was emitted before running tsc --noEmit',
  );
  assert.doesNotMatch(
    typesGuardMatch[0],
    /\|\|\s*(?:true|:)\b/,
    'apps/web/.next/types guard must not mask failure with || true',
  );

  const tscMatch = typecheckJob.match(/cd\s+apps\/web\s+&&\s+npx\s+tsc\s+--noEmit[^\n]*/);
  assert.ok(tscMatch, 'Type Check job must run `tsc --noEmit` in apps/web');
  assert.doesNotMatch(
    tscMatch[0],
    /\|\|\s*(?:true|:)\b/,
    'web tsc --noEmit must not mask failure with || true',
  );

  assert.ok(
    typegenMatch.index < typesGuardMatch.index && typesGuardMatch.index < tscMatch.index,
    'Type Check job must run next typegen -> apps/web/.next/types guard -> web tsc --noEmit in strict order',
  );

  const lintJob = stripYamlComments(extractJobBlock(yml, 'lint'));
  assert.doesNotMatch(
    lintJob,
    /^\s*(?:-\s+)?continue-on-error\s*:\s*true\b/m,
    'Lint job must not use continue-on-error: true',
  );
  const webLintMatch = lintJob.match(/pnpm\s+--filter\s+web\s+lint\s+--max-warnings\s+\d+[^\n]*/);
  assert.ok(webLintMatch, 'Lint job must run `pnpm --filter web lint --max-warnings <N>`');
  assert.doesNotMatch(
    webLintMatch[0],
    /\|\|\s*(?:true|:)\b/,
    'web lint must not mask failure with || true',
  );
}

describe('P296 (FG-WEB-TYPES-GAPS): web .next/types and e2e are type-checked and linted in gating CI', () => {
  it('P296-1: apps/web/tsconfig.json includes .next/types and does NOT exclude .next', () => {
    validateWebTsconfigNextTypes(readJson(WEB_TSCONFIG_PATH));
  });

  it('P296-2: apps/web/tsconfig.json does NOT exclude e2e/** or playwright.config.ts', () => {
    assert.ok(fs.existsSync(WEB_PLAYWRIGHT_CFG), 'apps/web/playwright.config.ts must exist');
    const e2eTsFiles = collectTsFiles(WEB_E2E_DIR);
    assert.ok(e2eTsFiles.length > 0, 'apps/web/e2e must contain TypeScript spec files');
    validateWebTsconfigE2e(readJson(WEB_TSCONFIG_PATH));
  });

  it('P296-3: apps/web/eslint.config.mjs lints e2e/** and playwright.config.ts without the false Playwright comment or TS-rule bypasses', () => {
    validateWebEslintConfig(fs.readFileSync(WEB_ESLINT_PATH, 'utf8'));
  });

  it('P296-4: ci-cd.yml gates .next/types generation + web typecheck, web lint, and registers this contract spec', () => {
    validateCiWorkflow(fs.readFileSync(CI_WORKFLOW_PATH, 'utf8'));
  });

  it('P296-5: negative controls reject bypass mutants (globs, comment apostrophes, multi-globalIgnores, array rule-off, YAML comments/reordering/masking)', () => {
    // tsconfig mutants
    assert.throws(() =>
      validateWebTsconfigNextTypes({
        include: ['next-env.d.ts', '.next/types/**/*.ts'],
        exclude: ['node_modules', '.next/types/**/*.ts'],
      }),
    );
    assert.throws(() =>
      validateWebTsconfigNextTypes({
        include: ['next-env.d.ts', '.next/types/**/*.ts'],
        exclude: ['node_modules', '**/.next/**'],
      }),
    );
    assert.throws(() =>
      validateWebTsconfigE2e({
        include: ['**/*.ts'],
        exclude: ['node_modules', 'e2e/**/*.spec.ts'],
      }),
    );
    assert.throws(() =>
      validateWebTsconfigE2e({
        include: ['**/*.ts'],
        exclude: ['node_modules', '**/playwright.config.ts'],
      }),
    );

    // eslint mutants: second globalIgnores, comment apostrophe desync, **/e2e/**, array rule off
    assert.throws(() =>
      validateWebEslintConfig(`
        export default defineConfig([
          globalIgnores([".next/**"]),
          globalIgnores(["e2e/**"]),
        ]);
      `),
    );
    assert.throws(() =>
      validateWebEslintConfig(`
        export default defineConfig([
          globalIgnores([
            // Playwright's files shouldn't be skipped
            "e2e/**",
          ]),
        ]);
      `),
    );
    assert.throws(() =>
      validateWebEslintConfig(`
        export default defineConfig([
          globalIgnores(["**/playwright.config.ts"]),
        ]);
      `),
    );
    assert.throws(() =>
      validateWebEslintConfig(`
        export default defineConfig([
          { rules: { "@typescript-eslint/no-explicit-any": ["off"] } },
          globalIgnores([".next/**"]),
        ]);
      `),
    );
    assert.throws(() =>
      validateWebEslintConfig(`
        export default defineConfig([
          { rules: { "prefer-const": [0] } },
          globalIgnores([".next/**"]),
        ]);
      `),
    );

    // ci-cd.yml mutants: commented-out command, reversed order, continue-on-error, || true
    const validYml = `
jobs:
  lint-and-typecheck:
    steps:
      - run: node --test scripts/ci/web-types-gaps.spec.mjs
      - run: |
          pnpm --filter web exec next typegen
          test -d apps/web/.next/types
      - run: cd apps/web && npx tsc --noEmit
  lint:
    steps:
      - run: pnpm --filter web lint --max-warnings 26
`;
    validateCiWorkflow(validYml);
    assert.throws(() =>
      validateCiWorkflow(validYml.replace('test -d apps/web/.next/types', '# test -d apps/web/.next/types')),
    );
    assert.throws(() =>
      validateCiWorkflow(`
jobs:
  lint-and-typecheck:
    steps:
      - run: node --test scripts/ci/web-types-gaps.spec.mjs
      - run: cd apps/web && npx tsc --noEmit
      - run: |
          pnpm --filter web exec next typegen
          test -d apps/web/.next/types
  lint:
    steps:
      - run: pnpm --filter web lint --max-warnings 26
`),
    );
    assert.throws(() =>
      validateCiWorkflow(validYml.replace('npx tsc --noEmit', 'npx tsc --noEmit || true')),
    );
    assert.throws(() =>
      validateCiWorkflow(
        validYml.replace('    steps:\n      - run: pnpm --filter web lint', '    steps:\n      - continue-on-error: true\n        run: pnpm --filter web lint'),
      ),
    );
  });
});
