import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MANIFEST_PATH = path.join(ROOT, 'architecture/semantic-data-ownership.json');
const SCHEMA_PATH = path.join(ROOT, 'packages/db/prisma/schema.prisma');
const MODULES_DIR = path.join(ROOT, 'apps/server/src/modules');
const CORE_DIR = path.join(ROOT, 'apps/server/src/core');

function validOwnerSet() {
  const mods = fs
    .readdirSync(MODULES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
  const cores = fs
    .readdirSync(CORE_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => `core/${d.name}`);
  return new Set([...mods, ...cores]);
}

describe('LC-D41 Wave 5 (EG-027): 100% canonical semantic data ownership across all Prisma models', () => {
  it('assigns every schema.prisma model to an existing server module or core subsystem with 0 unassigned', () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    assert.equal(manifest.schema, 'keyflowos.architecture.semantic-data-ownership.v1');
    assert.equal(manifest.totals?.unassigned, 0);

    const schemaSrc = fs.readFileSync(SCHEMA_PATH, 'utf8');
    const schemaModels = [...schemaSrc.matchAll(/^model (\w+)\s*\{/gm)].map((m) => m[1]).sort();
    const manifestModels = Object.keys(manifest.owners ?? {}).sort();

    const missing = schemaModels.filter((m) => !(m in manifest.owners));
    const stale = manifestModels.filter((m) => !schemaModels.includes(m));
    assert.deepEqual(missing, [], `Prisma models missing canonical owner in semantic-data-ownership.json: ${missing.join(', ')}`);
    assert.deepEqual(stale, [], `Stale models in semantic-data-ownership.json not in schema.prisma: ${stale.join(', ')}`);
    assert.equal(manifest.totals?.models, schemaModels.length);

    const allowed = validOwnerSet();
    const invalid = [];
    for (const [model, owner] of Object.entries(manifest.owners)) {
      if (typeof owner !== 'string' || owner === 'unassigned' || !allowed.has(owner)) {
        invalid.push(`${model} -> ${String(owner)}`);
      }
    }
    assert.deepEqual(invalid, [], `Models with invalid or unassigned semantic owner: ${invalid.join(', ')}`);
  });
});
