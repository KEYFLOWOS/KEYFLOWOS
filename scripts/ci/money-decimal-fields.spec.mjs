/**
 * Audit Finding 6: CI guard ensuring money columns never regress to Float.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const SCHEMA_PATH = path.join(ROOT, 'packages/db/prisma/schema.prisma');

const REQUIRED_DECIMAL_FIELDS = [
  ['Contact', 'averageSpend'],
  ['Deal', 'value'],
  ['StaffMember', 'hourlyRate'],
  ['Project', 'hourlyRate'],
  ['TimeEntry', 'hourlyRate'],
  ['CustomsDeclaration', 'declaredValue'],
  ['CustomsDeclaration', 'totalCharges'],
];

test('Audit Finding 6: money columns in schema.prisma use Decimal(18, 4) instead of Float', () => {
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  for (const [modelName, fieldName] of REQUIRED_DECIMAL_FIELDS) {
    const modelRe = new RegExp(`^model\\s+${modelName}\\s*\\{([\\s\\S]*?)^\\}`, 'm');
    const match = schema.match(modelRe);
    assert.ok(match, `Model ${modelName} not found in schema.prisma`);
    const fieldRe = new RegExp(`^\\s+${fieldName}\\s+(\\S+)`, 'm');
    const fieldMatch = match[1].match(fieldRe);
    assert.ok(fieldMatch, `Field ${modelName}.${fieldName} not found in schema.prisma`);
    assert.match(
      fieldMatch[1],
      /^Decimal\??$/,
      `${modelName}.${fieldName} must be Decimal (found ${fieldMatch[1]})`,
    );
  }
});
