import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MONEY_UTIL = path.join(ROOT, 'apps/server/src/modules/finance/money-ledger.util.ts');
const POSTING_SVC = path.join(ROOT, 'apps/server/src/modules/finance/posting.service.ts');

describe('LC-D41 Wave 6 (EG-018): exact fixed-scale money math & double-entry posting invariants', () => {
  it('money-ledger.util.ts has zero external dependencies and uses BigInt fixed-scale arithmetic', () => {
    const src = fs.readFileSync(MONEY_UTIL, 'utf8');
    const imports = [...src.matchAll(/^\s*import\s+.*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    assert.deepEqual(imports, [], 'money-ledger.util.ts must stay zero-dependency');
    assert.match(src, /MONEY_SCALE = 10_000n/);
    assert.match(src, /export function verifyDoubleEntryBalance/);
    assert.match(src, /export function allocateProportionally/);
  });

  it('PostingService retains strict pre-transaction validatePosting and Decimal summation', () => {
    const src = fs.readFileSync(POSTING_SVC, 'utf8');
    assert.match(src, /export function validatePosting/);
    assert.match(src, /export function sumEntries/);
    assert.match(src, /Prisma\.Decimal/);
  });
});
