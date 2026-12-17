/**
 * Audit Finding 4: CI gate enforcing that every Prisma model carrying a
 * `businessId` column is either in `BUSINESS_ID_MODELS` (auto-scoped) or
 * explicitly justified in `EXPLICITLY_UNSCOPED_BUSINESS_ID_MODELS` in
 * `packages/db/src/client.ts`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const SCHEMA_PATH = path.join(ROOT, 'packages/db/prisma/schema.prisma');
const CLIENT_PATH = path.join(ROOT, 'packages/db/src/client.ts');

function parseSchemaBusinessIdModels(schemaSrc) {
  const models = [];
  for (const m of schemaSrc.matchAll(/^model\s+([A-Za-z][A-Za-z0-9_]*)\s*\{([\s\S]*?)^\}/gm)) {
    if (/^\s+businessId\s+String/m.test(m[2])) {
      models.push(m[1]);
    }
  }
  return models;
}

function parseListedModels(clientSrc) {
  const start = clientSrc.indexOf('BUSINESS_ID_MODELS = new Set([');
  assert.ok(start > -1, 'BUSINESS_ID_MODELS not found in packages/db/src/client.ts');
  const end = clientSrc.indexOf(']);', start);
  assert.ok(end > start, 'BUSINESS_ID_MODELS closing ]); not found');
  const body = clientSrc.slice(start, end);
  return new Set([...body.matchAll(/'([A-Za-z][A-Za-z0-9_]*)'/g)].map((m) => m[1]));
}

function parseExplicitlyUnscopedModels(clientSrc) {
  const start = clientSrc.indexOf('EXPLICITLY_UNSCOPED_BUSINESS_ID_MODELS');
  assert.ok(start > -1, 'EXPLICITLY_UNSCOPED_BUSINESS_ID_MODELS not found in packages/db/src/client.ts');
  const braceStart = clientSrc.indexOf('Object.freeze({', start);
  assert.ok(braceStart > start, 'EXPLICITLY_UNSCOPED_BUSINESS_ID_MODELS Object.freeze({ not found');
  const end = clientSrc.indexOf('});', braceStart);
  assert.ok(end > braceStart, 'EXPLICITLY_UNSCOPED_BUSINESS_ID_MODELS closing }); not found');
  const body = clientSrc.slice(braceStart, end);
  const map = new Map();
  for (const m of body.matchAll(/^\s*([A-Za-z][A-Za-z0-9_]*)\s*:\s*'([^']+)'/gm)) {
    map.set(m[1], m[2]);
  }
  return map;
}

test('Audit Finding 4: every schema.prisma model with businessId is in BUSINESS_ID_MODELS or EXPLICITLY_UNSCOPED_BUSINESS_ID_MODELS with a written reason', () => {
  const schemaSrc = fs.readFileSync(SCHEMA_PATH, 'utf8');
  const clientSrc = fs.readFileSync(CLIENT_PATH, 'utf8');

  const schemaModels = parseSchemaBusinessIdModels(schemaSrc);
  const scoped = parseListedModels(clientSrc);
  const exempt = parseExplicitlyUnscopedModels(clientSrc);

  assert.ok(schemaModels.length >= 340, `Expected >= 340 businessId models, got ${schemaModels.length}`);
  assert.ok(exempt.size > 0, 'Expected explicit exemptions in EXPLICITLY_UNSCOPED_BUSINESS_ID_MODELS');

  const missing = schemaModels.filter((m) => !scoped.has(m) && !exempt.has(m));
  assert.deepEqual(
    missing,
    [],
    `Models with businessId missing from both BUSINESS_ID_MODELS and EXPLICITLY_UNSCOPED_BUSINESS_ID_MODELS: ${missing.join(', ')}`,
  );

  const overlap = [...scoped].filter((m) => exempt.has(m));
  assert.deepEqual(
    overlap,
    [],
    `Models listed in BOTH BUSINESS_ID_MODELS and EXPLICITLY_UNSCOPED_BUSINESS_ID_MODELS: ${overlap.join(', ')}`,
  );

  for (const [model, reason] of exempt.entries()) {
    assert.ok(reason.trim().length >= 20, `Exemption reason for ${model} must be descriptive (>= 20 chars)`);
  }
});
