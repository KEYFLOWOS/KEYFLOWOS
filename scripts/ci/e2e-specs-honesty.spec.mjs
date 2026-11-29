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

/**
 * Strip `//` and `/* ... *\/` comments from JS/TS source while preserving
 * string and regex-safe literals so commented-out guards cannot satisfy checks.
 */
export function stripTsComments(src) {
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

export function validateMockedSpecHasLiveSkip(rawSrc, label) {
  const src = stripTsComments(rawSrc);
  assert.match(
    src,
    /\btest\.skip\(\s*process\.env\.E2E_LIVE\s*===\s*["']1["']\s*,/,
    `${label} mocks api.test.local and must declare test.skip(process.env.E2E_LIVE === "1", ...)`,
  );
}

export function validateNoSwallowedExpectCatch(rawSrc, label) {
  const src = stripTsComments(rawSrc);
  // Reject any `.catch(` on the same statement as `expect(...)` (single or multi-line).
  for (const line of src.split(/\r?\n/)) {
    if (/\bexpect\s*(?:\.\s*(?:soft|poll))?\s*\(/.test(line)) {
      assert.doesNotMatch(
        line,
        /\.catch\s*\(/,
        `${label} must not attach .catch(...) to an expect(...) assertion: ${line.trim()}`,
      );
    }
  }
  assert.doesNotMatch(
    src,
    /\bexpect\s*(?:\.\s*(?:soft|poll))?\s*\([\s\S]{0,240}?\)\s*\.\s*(?:not\s*\.\s*)?(?:toHaveCount|toBeVisible|toBeHidden|toBe|toEqual|toContain|toMatch|toBeTruthy|toBeFalsy|toBeGreaterThan|toHaveText|toContainText|toHaveValue|toHaveURL|toBeEnabled|toBeDisabled)\s*\([^;]{0,160}?\)\s*\.\s*catch\s*\(/,
    `${label} must not swallow an expect(...) matcher failure with .catch(...)`,
  );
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
  assert.match(
    src,
    /\bretries\s*:\s*0\s*,/,
    'apps/web/playwright.config.ts must set retries: 0 (no silent CI retries on mocked specs)',
  );
  assert.doesNotMatch(
    src,
    /\bretries\s*:\s*[^,\n]*\?\s*[1-9]\d*/,
    'apps/web/playwright.config.ts must not enable non-zero retries in CI',
  );
}

export function validateNoPermanentFixme(rawSrc, label) {
  const src = stripTsComments(rawSrc);
  assert.doesNotMatch(
    src,
    /\btest\.fixme\s*\(/,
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
  const lines = yml.split(/\r?\n/);
  const active = lines.filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(
    active,
    /scripts\/ci\/e2e-specs-honesty\.spec\.mjs/,
    'ci-cd.yml must run scripts/ci/e2e-specs-honesty.spec.mjs in Check every script spec runs in CI',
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

  it('P298-7: negative controls reject bypass mutants for every P298 invariant', () => {
    assert.throws(
      () => validateMockedSpecHasLiveSkip('// test.skip(process.env.E2E_LIVE === "1", "mock");\nconst API = "http://api.test.local";', 'mutant'),
      /must declare test\.skip/,
    );
    assert.throws(
      () => validateNoSwallowedExpectCatch('await expect(detail, "closes").toHaveCount(0, { timeout: 5_000 }).catch(() => {});', 'mutant'),
      /must not attach \.catch/,
    );
    assert.throws(
      () => validateNoSwallowedExpectCatch('await expect(detail)\n  .toBeVisible({ timeout: 5_000 })\n  .catch(() => {});', 'mutant'),
      /must not swallow an expect/,
    );
    assert.throws(
      () => validateCatalogPhotoStepNoSilentSkip('if ((await upload.count()) === 0) {\n  await page.keyboard.press("Escape");\n  return;\n}'),
      /must not silently return early/,
    );
    assert.throws(
      () => validatePlaywrightRetriesZero('export default defineConfig({ retries: process.env.CI && !LIVE ? 1 : 0, });'),
      /must set retries: 0/,
    );
    assert.throws(
      () => validateNoPermanentFixme('test("pending", async () => { test.fixme(true, "later"); });', 'mutant'),
      /must not contain permanent test\.fixme/,
    );
    assert.throws(
      () => validateCiE2eCommentAndRegistration('# every /app/* spec seeds kf_token=test-token-e2e\nnode --test scripts/ci/e2e-specs-honesty.spec.mjs'),
      /kf_token=test-token-e2e/,
    );
    assert.throws(
      () => validateCiE2eCommentAndRegistration('# nothing is skipped silently\nnode --test scripts/ci/e2e-specs-honesty.spec.mjs'),
      /nothing is skipped silently/,
    );
  });
});
