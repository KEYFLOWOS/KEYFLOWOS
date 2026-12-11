/**
 * LC-D41 Wave 37 (EG-018 / M09): Shrink-Only CI Ratchet Against New Float Money Columns.
 *
 * Constitutional invariant (C03.9 / C05.9 / LIB-00424 / LIB-01230 / Spec 02):
 *   Binary IEEE-754 Float columns introduce rounding drift on currency amounts.
 *   All new monetary columns in `packages/db/prisma/schema.prisma` MUST use
 *   exact `Decimal` (`@db.Decimal(18, 4)` or `@db.Decimal(12, 2)`), NEVER `Float`.
 *
 *   - Fails CI if ANY new monetary `Float` column is added to `schema.prisma`.
 *   - Fails CI if a grandfathered column is migrated to `Decimal` (or removed)
 *     without also shrinking `scripts/ci/float-money-columns-baseline.json`.
 *   - Includes a synthetic negative-control self-test so the scanner cannot
 *     silently become vacuous.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCHEMA_PATH = path.join(ROOT, 'packages', 'db', 'prisma', 'schema.prisma');
const BASELINE_PATH = path.join(ROOT, 'scripts', 'ci', 'float-money-columns-baseline.json');

export const MONEY_FIELD_RE =
  /^(?:total$|.*(?:amount|price|cost|subtotal|tax(?!Id|Code|Type|Rate)|fee|balance|credit(?!Score)|debit|discount(?!Code|Percent|Type|Rate)|revenue(?!QualityScore)|payout|refund|deposit|salary|wage|tip|commission(?!Rate|Percent)|budget|spent|paid(?!At|By|Date)|due(?!At|Date)|owed|profit|contractValue|lifetimeValue))/i;

export const NON_MONEY_SUFFIX_RE =
  /(?:Percent|Rate|Score|Count|Ratio|Index|Weight|Factor|Threshold|Multiplier|Points|Customers|Orders|Contacts|Users|Items|Views|Clicks|Impressions|Sessions|Events|Messages|Posts|Leads|Deals|Tickets|Hours|Minutes|Seconds|Days)$/i;

export function scanFloatMoneyColumns(schemaSource) {
  let currentModel = null;
  const floatMoney = [];
  const decimalMoney = [];

  for (const rawLine of schemaSource.split(/\r?\n/)) {
    const line = rawLine.replace(/\/\/.*$/, '');
    const modelMatch = /^\s*model\s+(\w+)\s*\{/.exec(line);
    if (modelMatch) {
      currentModel = modelMatch[1];
      continue;
    }
    if (line.trim() === '}') {
      currentModel = null;
      continue;
    }
    if (!currentModel) continue;

    const fieldMatch = /^\s+(\w+)\s+(Float|Decimal)\b/.exec(line);
    if (!fieldMatch) continue;
    const [, field, type] = fieldMatch;
    if (!MONEY_FIELD_RE.test(field) || NON_MONEY_SUFFIX_RE.test(field)) continue;

    const qualified = `${currentModel}.${field}`;
    if (type === 'Float') floatMoney.push(qualified);
    else decimalMoney.push(qualified);
  }

  return {
    floatMoney: [...new Set(floatMoney)].sort(),
    decimalMoney: [...new Set(decimalMoney)].sort(),
  };
}

test('EG-018 (M09): scanner catches synthetic Float money columns and allows Decimal', () => {
  const sample = `
model SyntheticPayout {
  id           String   @id
  grossAmount  Float
  feeAmount    Decimal  @db.Decimal(18, 4)
  total        Float?
  taxRate      Float    @default(0.125)
  riskScore    Float    @default(0)
}
`;
  const { floatMoney, decimalMoney } = scanFloatMoneyColumns(sample);
  assert.deepEqual(floatMoney, ['SyntheticPayout.grossAmount', 'SyntheticPayout.total']);
  assert.deepEqual(decimalMoney, ['SyntheticPayout.feeAmount']);
});

test('EG-018 (M09): zero new Float money columns in packages/db/prisma/schema.prisma (shrink-only baseline)', () => {
  const schemaSrc = fs.readFileSync(SCHEMA_PATH, 'utf8');
  const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
  assert.ok(Array.isArray(baseline.floatMoneyColumns), 'baseline.floatMoneyColumns must be an array');

  const { floatMoney, decimalMoney } = scanFloatMoneyColumns(schemaSrc);
  assert.ok(decimalMoney.length >= 20, `expected >= 20 Decimal money columns, got ${decimalMoney.length}`);

  const baselineSet = new Set(baseline.floatMoneyColumns);
  const actualSet = new Set(floatMoney);

  const newlyIntroduced = floatMoney.filter((col) => !baselineSet.has(col));
  const staleMigrated = baseline.floatMoneyColumns.filter((col) => !actualSet.has(col));

  assert.deepEqual(
    newlyIntroduced,
    [],
    `New Float money column(s) forbidden by EG-018 (use Decimal instead): ${newlyIntroduced.join(', ')}`,
  );
  assert.deepEqual(
    staleMigrated,
    [],
    `Migrated/removed Float money column(s) still listed in baseline — shrink float-money-columns-baseline.json: ${staleMigrated.join(', ')}`,
  );
});
