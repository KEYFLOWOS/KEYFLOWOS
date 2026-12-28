/**
 * STORAGE-HARDENING-01: Fail-closed storage architecture guardrails.
 *
 * Enforces:
 *   1. Zero raw binary `Bytes` columns in `packages/db/prisma/schema.prisma`
 *      (binary uploads belong in S3/R2 ObjectStorageService, never Postgres).
 *   2. Explicit `--maxmemory` cap on `docker-compose.yml` Redis service so
 *      bursty multi-tenant traffic cannot OOM-crash the host.
 *   3. Zero-dependency async IndexedDB helper (`apps/web/src/lib/indexed-store.ts`)
 *      exports `idbGet`, `idbSet`, `idbDelete`, and `requestPersistentStorage`.
 *
 * Pure Node 22 built-ins only.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('STORAGE-HARDENING-01: Storage architecture guardrails', () => {
  it('Prisma schema stores zero raw binary Bytes columns (use S3/R2 ObjectStorageService)', () => {
    const schema = fs.readFileSync(
      path.join(ROOT, 'packages', 'db', 'prisma', 'schema.prisma'),
      'utf8',
    );
    const bytesMatches = schema.match(/^\s+\w+\s+Bytes\b/gm) ?? [];
    assert.deepEqual(
      bytesMatches,
      [],
      `Found raw binary Bytes columns in schema.prisma: ${bytesMatches.join(', ')}`,
    );
  });

  it('docker-compose.yml caps Redis maxmemory explicitly', () => {
    const compose = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
    const redisBlock = compose.match(/^  redis:[\s\S]*?(?=^  \w+:|\Z)/m)?.[0] ?? '';
    assert.ok(redisBlock.length > 0, 'Expected redis service in docker-compose.yml');
    assert.ok(
      redisBlock.includes('--maxmemory'),
      'docker-compose.yml redis service must configure --maxmemory',
    );
  });

  it('apps/web/src/lib/indexed-store.ts exports async IndexedDB helpers with fallback', () => {
    const src = fs.readFileSync(
      path.join(ROOT, 'apps', 'web', 'src', 'lib', 'indexed-store.ts'),
      'utf8',
    );
    for (const sym of [
      'export async function idbGet',
      'export async function idbSet',
      'export async function idbDelete',
      'export async function requestPersistentStorage',
    ]) {
      assert.ok(src.includes(sym), `Missing export ${sym}`);
    }
  });
});
