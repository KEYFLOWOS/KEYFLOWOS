import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// P298 (FG-E2E-SPECS, D-331):
// Pre-install contract spec (node:* builtins only) pinning the 6 static E2E
// honesty invariants from FALSE-GREEN-AUDIT-2026-11-28 (with runtime behavior
// for `amountAfter("(30d)")` and `playwright.config.ts` `retries === 0` pinned
// in `apps/web/src/__tests__/e2e-specs-p298.test.ts`):
//   1. `public-flows.spec.ts` and `sweep-public-quote.spec.ts` skip under
//      `E2E_LIVE === "1"` because they mock `http://api.test.local`.
//   2. `g-sell-online.spec.ts` never attaches `.catch(...)` to an `expect(...)`
//      assertion chain.
//   3. `b-catalog.spec.ts` photo step does not silently return when no file
//      input is present; it exercises the real V1 photo / Image link contract.
//   4. `playwright.config.ts` sets `retries: 0` (no mocked-CI retry masking).
//   5. `.github/workflows/ci-cd.yml` removes the stale/false `kf_token=test-token-e2e`
//      and "nothing is skipped silently" claims above `e2e-mocked` and registers
//      this contract spec in `Check every script spec runs in CI`.
//   6. `sweep-expense-receipt.spec.ts` contains zero permanent `test.fixme(` calls.

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'case',
  'throw',
  'in',
  'of',
  'typeof',
  'void',
  'delete',
  'new',
  'yield',
  'await',
  'else',
  'do',
]);

/**
 * Strip `//` and `/* ... *\/` comments from JS/TS source while respecting
 * string literals, template literals, and regex literals (including `[...]`
 * character classes and `\\` escapes) so regexes like `/['’]/`, `/[/*]/`, or
 * `/^https:\/\/\//` cannot desync comment stripping.
 */
export function stripTsComments(src) {
  let out = '';
  let i = 0;
  let lastTokenKind = 'punct'; // 'punct' | 'expr-end' | 'keyword'

  const isIdentStart = (c) => /[A-Za-z_$]/.test(c);
  const isIdentPart = (c) => /[A-Za-z0-9_$]/.test(c);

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
      lastTokenKind = 'expr-end';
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
      out += ' ';
      continue;
    }

    // Regex literal when `/` appears in expression-start position.
    if (ch === '/' && lastTokenKind !== 'expr-end') {
      out += ch;
      i += 1;
      let inClass = false;
      while (i < src.length) {
        const c = src[i];
        out += c;
        i += 1;
        if (c === '\\' && i < src.length) {
          out += src[i];
          i += 1;
        } else if (c === '[') {
          inClass = true;
        } else if (c === ']') {
          inClass = false;
        } else if (c === '/' && !inClass) {
          while (i < src.length && /[a-z]/i.test(src[i])) {
            out += src[i];
            i += 1;
          }
          break;
        } else if (c === '\n') {
          break;
        }
      }
      lastTokenKind = 'expr-end';
      continue;
    }

    if (isIdentStart(ch)) {
      let word = ch;
      i += 1;
      while (i < src.length && isIdentPart(src[i])) {
        word += src[i];
        i += 1;
      }
      out += word;
      lastTokenKind = REGEX_PRECEDING_KEYWORDS.has(word) ? 'keyword' : 'expr-end';
      continue;
    }

    if (/[0-9]/.test(ch)) {
      let num = ch;
      i += 1;
      while (i < src.length && /[0-9a-zA-Z._]/.test(src[i])) {
        num += src[i];
        i += 1;
      }
      out += num;
      lastTokenKind = 'expr-end';
      continue;
    }

    out += ch;
    i += 1;
    if (!/\s/.test(ch)) {
      lastTokenKind = ch === ')' || ch === ']' ? 'expr-end' : 'punct';
    }
  }
  return out;
}

/**
 * Strip YAML comment lines and unquoted inline `#` comments (respecting `\\`
 * escapes inside double-quoted strings).
 */
function stripYamlComments(block) {
  return block
    .split(/\r?\n/)
    .map((line) => {
      let inSingle = false;
      let inDouble = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (inDouble && ch === '\\') {
          i += 1;
          continue;
        }
        if (ch === "'" && !inDouble) {
          inSingle = !inSingle;
        } else if (ch === '"' && !inSingle) {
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

export function validateMockedSpecHasLiveSkip(rawSrc, label) {
  const src = stripTsComments(rawSrc);
  assert.match(
    src,
    /\btest\s*\.\s*skip\s*\(\s*process\.env\.E2E_LIVE\s*===\s*["']1["']\s*,/,
    `${label} mocks api.test.local and must declare test.skip(process.env.E2E_LIVE === "1", ...)`,
  );
}

/**
 * Scan every `expect(...)` / `expect.soft(...)` / `expect.poll(...)` call
 * statement up to its statement terminator `;` (tracking nested `()`, `[]`,
 * `{}`, string/template literals, and regex literals) and reject any `.catch(`
 * chained onto it.
 */
export function validateNoSwallowedExpectCatch(rawSrc, label) {
  const src = stripTsComments(rawSrc);
  const expectRe = /\bexpect\s*(?:\.\s*(?:soft|poll))?\s*\(/g;
  const isIdentStart = (c) => /[A-Za-z_$]/.test(c);
  const isIdentPart = (c) => /[A-Za-z0-9_$]/.test(c);

  for (const match of src.matchAll(expectRe)) {
    let i = match.index + match[0].length - 1;
    let paren = 0;
    let bracket = 0;
    let brace = 0;
    let lastTokenKind = 'punct';
    let stmt = '';
    while (i < src.length) {
      const ch = src[i];
      if (ch === '"' || ch === "'" || ch === '`') {
        const quote = ch;
        stmt += ch;
        i += 1;
        while (i < src.length) {
          const c = src[i];
          stmt += c;
          i += 1;
          if (c === '\\' && i < src.length) {
            stmt += src[i];
            i += 1;
          } else if (c === quote) {
            break;
          }
        }
        lastTokenKind = 'expr-end';
        continue;
      }
      if (ch === '/' && lastTokenKind !== 'expr-end') {
        stmt += ch;
        i += 1;
        let inClass = false;
        while (i < src.length) {
          const c = src[i];
          stmt += c;
          i += 1;
          if (c === '\\' && i < src.length) {
            stmt += src[i];
            i += 1;
          } else if (c === '[') {
            inClass = true;
          } else if (c === ']') {
            inClass = false;
          } else if (c === '/' && !inClass) {
            while (i < src.length && /[a-z]/i.test(src[i])) {
              stmt += src[i];
              i += 1;
            }
            break;
          } else if (c === '\n') {
            break;
          }
        }
        lastTokenKind = 'expr-end';
        continue;
      }
      if (isIdentStart(ch)) {
        let word = ch;
        i += 1;
        while (i < src.length && isIdentPart(src[i])) {
          word += src[i];
          i += 1;
        }
        stmt += word;
        lastTokenKind = REGEX_PRECEDING_KEYWORDS.has(word) ? 'keyword' : 'expr-end';
        continue;
      }
      if (/[0-9]/.test(ch)) {
        let num = ch;
        i += 1;
        while (i < src.length && /[0-9a-zA-Z._]/.test(src[i])) {
          num += src[i];
          i += 1;
        }
        stmt += num;
        lastTokenKind = 'expr-end';
        continue;
      }
      if (ch === '(') paren += 1;
      else if (ch === ')') paren = Math.max(0, paren - 1);
      else if (ch === '[') bracket += 1;
      else if (ch === ']') bracket = Math.max(0, bracket - 1);
      else if (ch === '{') brace += 1;
      else if (ch === '}') brace = Math.max(0, brace - 1);
      else if (ch === ';' && paren === 0 && bracket === 0 && brace === 0) {
        break;
      }
      stmt += ch;
      i += 1;
      if (!/\s/.test(ch)) {
        lastTokenKind = ch === ')' || ch === ']' ? 'expr-end' : 'punct';
      }
    }
    assert.doesNotMatch(
      stmt,
      /\.\s*catch\s*\(/,
      `${label} must not attach .catch(...) to an expect(...) assertion: ${stmt.replace(/\s+/g, ' ').slice(0, 140)}`,
    );
  }
}

export function validateCatalogPhotoStepNoSilentSkip(rawSrc) {
  const src = stripTsComments(rawSrc);
  assert.doesNotMatch(
    src,
    /no photo field offered/i,
    'b-catalog.spec.ts must not skip the photo step with "no photo field offered"',
  );
  assert.doesNotMatch(
    src,
    /if\s*\(\s*\(?\s*await\s+upload\.count\(\)\s*\)?\s*===\s*0\s*\)\s*\{[\s\S]{0,240}?\breturn\s*;/,
    'b-catalog.spec.ts must not silently return early when input[type="file"] count is 0',
  );
  assert.match(
    src,
    /image link/i,
    'b-catalog.spec.ts photo step must exercise the V1 Image link input when no file input is offered',
  );
}

export function validatePlaywrightRetriesZero(rawSrc) {
  const src = stripTsComments(rawSrc);
  const matches = [...src.matchAll(/\bretries\s*:\s*([^,}\]\n]+)/g)];
  assert.ok(
    matches.length >= 1,
    'apps/web/playwright.config.ts must set retries: 0 (no silent CI retries on mocked specs)',
  );
  for (const m of matches) {
    assert.equal(
      m[1].trim(),
      '0',
      `apps/web/playwright.config.ts must not set any non-zero or conditional retries value (found: ${m[1].trim()})`,
    );
  }
}

export function validateNoPermanentFixme(rawSrc, label) {
  const src = stripTsComments(rawSrc);
  assert.doesNotMatch(
    src,
    /\btest\s*\.\s*fixme\s*\(/,
    `${label} must not contain permanent test.fixme(...) stubs`,
  );
}

export function validateCiE2eCommentAndRegistration(yml) {
  assert.doesNotMatch(
    yml,
    /kf_token=test-token-e2e/,
    'ci-cd.yml must not retain the stale claim that workspace.ts seeds kf_token=test-token-e2e',
  );
  assert.doesNotMatch(
    yml,
    /nothing is skipped silently/i,
    'ci-cd.yml must not falsely claim "nothing is skipped silently" above a 3-file e2e-mocked list',
  );
  const typecheckJob = stripYamlComments(extractJobBlock(yml, 'lint-and-typecheck'));
  assert.match(
    typecheckJob,
    /^\s*(?:-\s+)?run\s*:\s*node\s+--test\b[^\n]*scripts\/ci\/e2e-specs-honesty\.spec\.mjs\b/m,
    'ci-cd.yml must run scripts/ci/e2e-specs-honesty.spec.mjs via active node --test in lint-and-typecheck',
  );
}

describe('P298 (FG-E2E-SPECS): Playwright E2E spec honesty & config invariants', () => {
  it('P298-1: public-flows.spec.ts and sweep-public-quote.spec.ts skip cleanly under E2E_LIVE=1', () => {
    validateMockedSpecHasLiveSkip(
      readRepoFile('apps/web/e2e/public-flows.spec.ts'),
      'apps/web/e2e/public-flows.spec.ts',
    );
    validateMockedSpecHasLiveSkip(
      readRepoFile('apps/web/e2e/sweep-public-quote.spec.ts'),
      'apps/web/e2e/sweep-public-quote.spec.ts',
    );
  });

  it('P298-2: g-sell-online.spec.ts does not swallow expect() failures with .catch()', () => {
    validateNoSwallowedExpectCatch(
      readRepoFile('apps/web/e2e/journeys/g-sell-online.spec.ts'),
      'apps/web/e2e/journeys/g-sell-online.spec.ts',
    );
  });

  it('P298-3: b-catalog.spec.ts photo step does not silently return when file input is absent', () => {
    validateCatalogPhotoStepNoSilentSkip(readRepoFile('apps/web/e2e/journeys/b-catalog.spec.ts'));
  });

  it('P298-4: playwright.config.ts sets retries: 0 (no silent CI retries)', () => {
    validatePlaywrightRetriesZero(readRepoFile('apps/web/playwright.config.ts'));
  });

  it('P298-5: sweep-expense-receipt.spec.ts has zero permanent test.fixme() stubs', () => {
    validateNoPermanentFixme(
      readRepoFile('apps/web/e2e/sweep-expense-receipt.spec.ts'),
      'apps/web/e2e/sweep-expense-receipt.spec.ts',
    );
  });

  it('P298-6: ci-cd.yml removes stale e2e-mocked claims and registers this contract spec', () => {
    validateCiE2eCommentAndRegistration(readRepoFile('.github/workflows/ci-cd.yml'));
  });

  it('P298-7: negative controls reject bypass mutants (including regex literals, block-comment fusion, unlisted matchers, retries expressions, inline YAML comments)', () => {
    // Live-skip mutants including unpaired quote inside regex literal before commented skip
    assert.throws(
      () => validateMockedSpecHasLiveSkip('// test.skip(process.env.E2E_LIVE === "1", "mock");\nconst API = "http://api.test.local";', 'mutant'),
      /must declare test\.skip/,
    );
    assert.throws(
      () => validateMockedSpecHasLiveSkip('const re = /\'/;\n// test.skip(process.env.E2E_LIVE === "1", "fake");', 'mutant'),
      /must declare test\.skip/,
    );

    // Swallowed expect().catch() mutants: single-line, multi-line unlisted matcher, regex with /*, //, [)];, and block-comment fusion
    assert.throws(
      () => validateNoSwallowedExpectCatch('await expect(detail, "closes").toHaveCount(0, { timeout: 5_000 }).catch(() => {});', 'mutant'),
      /must not attach \.catch/,
    );
    assert.throws(
      () => validateNoSwallowedExpectCatch('await expect(x)\n  .toBeGreaterThanOrEqual(400)\n  .catch(() => {});', 'mutant'),
      /must not attach \.catch/,
    );
    assert.throws(
      () => validateNoSwallowedExpectCatch('const r = /[/*]/;\nawait expect(x).toBeVisible().catch(() => {});', 'mutant'),
      /must not attach \.catch/,
    );
    assert.throws(
      () => validateNoSwallowedExpectCatch('await expect(url).toMatch(/^https:\\/\\/\\//).catch(() => {});', 'mutant'),
      /must not attach \.catch/,
    );
    assert.throws(
      () => validateNoSwallowedExpectCatch('await expect(x).toMatch(/[)];/).catch(() => {});', 'mutant'),
      /must not attach \.catch/,
    );
    assert.throws(
      () => validateNoSwallowedExpectCatch('await/*c*/expect(x).toBeVisible().catch(() => {});', 'mutant'),
      /must not attach \.catch/,
    );
    // Positive control: apostrophe inside regex literal on expect() does NOT bleed into a subsequent unrelated .catch()
    validateNoSwallowedExpectCatch("await expect(x).toMatch(/don't/);\nawait row.hover().catch(() => {});", 'valid');

    // b-catalog silent return mutant
    assert.throws(
      () => validateCatalogPhotoStepNoSilentSkip('if ((await upload.count()) === 0) {\n  await page.keyboard.press("Escape");\n  return;\n}'),
      /must not silently return early/,
    );

    // playwright retries mutants: ternary CI, falsy branch non-zero, project-level integer, 0 || 2, 0 ? 0 : 1
    assert.throws(
      () => validatePlaywrightRetriesZero('export default defineConfig({ retries: process.env.CI && !LIVE ? 1 : 0, });'),
      /must not set any non-zero or conditional retries/,
    );
    assert.throws(
      () => validatePlaywrightRetriesZero('export default defineConfig({ retries: 0, projects: [{ retries: LIVE ? 0 : 1 }] });'),
      /must not set any non-zero or conditional retries/,
    );
    assert.throws(
      () => validatePlaywrightRetriesZero('export default defineConfig({ retries: 0, projects: [{ retries: 2 }] });'),
      /must not set any non-zero or conditional retries/,
    );
    assert.throws(
      () => validatePlaywrightRetriesZero('export default defineConfig({ retries: 0 || 2 });'),
      /must not set any non-zero or conditional retries/,
    );
    assert.throws(
      () => validatePlaywrightRetriesZero('export default defineConfig({ retries: 0, projects: [{ retries: 0 ? 0 : 1 }] });'),
      /must not set any non-zero or conditional retries/,
    );

    // Permanent test.fixme mutant (including block-comment fusion)
    assert.throws(
      () => validateNoPermanentFixme('test("pending", async () => { test.fixme(true, "later"); });', 'mutant'),
      /must not contain permanent test\.fixme/,
    );
    assert.throws(
      () => validateNoPermanentFixme('else/*c*/test.fixme(true, "later");', 'mutant'),
      /must not contain permanent test\.fixme/,
    );

    // ci-cd.yml mutants: stale comment, false claim, inline YAML comment hiding registration
    const validYml = `
jobs:
  lint-and-typecheck:
    steps:
      - run: node --test scripts/ci/e2e-specs-honesty.spec.mjs
`;
    validateCiE2eCommentAndRegistration(validYml);
    assert.throws(
      () => validateCiE2eCommentAndRegistration('# every /app/* spec seeds kf_token=test-token-e2e\n' + validYml),
      /kf_token=test-token-e2e/,
    );
    assert.throws(
      () => validateCiE2eCommentAndRegistration('# nothing is skipped silently\n' + validYml),
      /nothing is skipped silently/,
    );
    assert.throws(
      () =>
        validateCiE2eCommentAndRegistration(`
jobs:
  lint-and-typecheck:
    steps:
      - run: node --test scripts/ci/ci-verdict.spec.mjs # scripts/ci/e2e-specs-honesty.spec.mjs
`),
      /must run scripts\/ci\/e2e-specs-honesty\.spec\.mjs/,
    );
  });
});
