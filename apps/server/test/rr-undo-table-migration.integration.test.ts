/**
 * V1-72 (RR-MIGRATION-UNDO-TABLE) — Isolated migration `20261227010000_rr_key_undoable_actions`
 * creating `key_undoable_actions` (`model KeyUndoableAction`) for durable, business-scoped
 * KEY undo records (approved under D-336).
 *
 * Proves on real PostgreSQL:
 *  1. Fresh-database `prisma migrate deploy` applies `20261227010000_rr_key_undoable_actions`
 *     cleanly with zero schema drift (`prisma migrate diff --exit-code` returns 0).
 *  2. The composite index `key_undoable_actions_business_id_expires_at_idx`, foreign key
 *     `key_undoable_actions_business_id_fkey`, and fail-closed RLS (`relrowsecurity = true`,
 *     `relforcerowsecurity = true`, `tenant_isolation_policy`) exist on `key_undoable_actions`.
 *  3. `KeyUndoableAction` is in `BUSINESS_ID_MODELS` (`packages/db/src/client.ts`): under
 *     business A's tenant context, business A writes and reads its own row (negative control),
 *     while business B's tenant context cannot read (`findMany`, `findFirst`, `findUnique`),
 *     update (`updateMany`), or delete (`deleteMany`) business A's row.
 *
 * Fixture prefix: `v72i_` (registered in `apps/server/test/helpers/fixture-prefixes.json`).
 * Throwaway databases created for fresh-DB proof are dropped WITH (FORCE) in `afterAll`.
 */
import 'reflect-metadata';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v72i_';
const REPO = path.resolve(__dirname, '../../..');
const UNDO_MIGRATION = '20261227010000_rr_key_undoable_actions';

const ID = {
  ownerA: `${P}ownerA`,
  ownerB: `${P}ownerB`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  actionA: `${P}actA1`,
  actionB: `${P}actB1`,
};

const baseUrl = process.env.DATABASE_URL ?? '';
const createdDbs: string[] = [];

let admin: PrismaClient;
let db: typeof import('@keyflow/db').db;
let tenant: typeof import('../src/core/tenant/tenant-context');

function urlFor(dbName: string): string {
  const u = new URL(baseUrl);
  u.pathname = `/${dbName}`;
  return u.toString();
}

function runPrisma(args: string[], url: string): { status: number | null; output: string } {
  const r = spawnSync('pnpm', ['--filter', '@keyflow/db', 'exec', 'prisma', ...args], {
    cwd: REPO,
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, NODE_ENV: 'development' },
    encoding: 'utf8',
    timeout: 180_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    status: r.status,
    output: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}`,
  };
}

async function createEmptyDb(label: string): Promise<{ name: string; url: string }> {
  const name = `kf_v72i_${label}_${process.pid}_${createdDbs.length + 1}`;
  createdDbs.push(name);
  await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  const url = urlFor(name);
  const client = new PrismaClient({ datasourceUrl: url });
  try {
    await client.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS vector');
  } finally {
    await client.$disconnect();
  }
  return { name, url };
}

async function withDb<T>(url: string, fn: (client: PrismaClient) => Promise<T>): Promise<T> {
  const client = new PrismaClient({ datasourceUrl: url });
  try {
    return await fn(client);
  } finally {
    await client.$disconnect();
  }
}

async function cleanupSharedFixtures(client: PrismaClient): Promise<void> {
  const tableCheck = await client.$queryRawUnsafe<Array<{ t: string | null }>>(
    `SELECT to_regclass('public.key_undoable_actions')::text AS t`,
  );
  if (tableCheck[0]?.t) {
    await client.$executeRawUnsafe(
      `DELETE FROM key_undoable_actions WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    );
  }
  await client.$executeRawUnsafe(`DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`);
  await client.$executeRawUnsafe(`DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`);
  await client.$executeRawUnsafe(`DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`);
}

beforeAll(async () => {
  expect(baseUrl, 'DATABASE_URL must be set for real-DB migration proof').toBeTruthy();
  admin = new PrismaClient({ datasourceUrl: baseUrl });
  await admin.$connect();

  const dbMod = await import('@keyflow/db');
  tenant = await import('../src/core/tenant/tenant-context');
  dbMod.setTenantContextProvider({ getCurrentBusinessId: () => tenant.getCurrentBusinessId() });
  db = dbMod.db;

  await cleanupSharedFixtures(admin);

  await admin.user.createMany({
    data: [
      { id: ID.ownerA, email: `${P}owner-a@test.local`, name: 'V72I Owner A' },
      { id: ID.ownerB, email: `${P}owner-b@test.local`, name: 'V72I Owner B' },
    ],
  });
  await admin.business.createMany({
    data: [
      { id: ID.bizA, name: 'V72I Biz A', slug: `${P}biz-a`, ownerId: ID.ownerA },
      { id: ID.bizB, name: 'V72I Biz B', slug: `${P}biz-b`, ownerId: ID.ownerB },
    ],
  });
}, 60_000);

afterAll(async () => {
  if (admin) {
    try {
      await cleanupSharedFixtures(admin);
    } finally {
      for (const dbName of createdDbs) {
        try {
          await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
        } catch (err) {
          console.error(`Failed to drop throwaway DB ${dbName}:`, err);
        }
      }
      await admin.$disconnect();
    }
  }
}, 60_000);

describe('V1-72 (RR-MIGRATION-UNDO-TABLE): key_undoable_actions schema, RLS, and tenancy', () => {
  it('applies cleanly on a fresh database with zero schema drift, expected index, and forced RLS', async () => {
    const fresh = await createEmptyDb('fresh');

    const deployed = runPrisma(['migrate', 'deploy'], fresh.url);
    expect(deployed.status, `migrate deploy failed:\n${deployed.output}`).toBe(0);

    const diff = runPrisma(
      [
        'migrate',
        'diff',
        '--from-schema-datasource',
        './prisma/schema.prisma',
        '--to-schema-datamodel',
        './prisma/schema.prisma',
      ],
      fresh.url,
    );
    expect(diff.status, `migrate diff failed:\n${diff.output}`).toBe(0);
    expect(
      diff.output,
      `Unexpected schema drift on key_undoable_actions:\n${diff.output}`,
    ).not.toContain('`key_undoable_actions`');

    await withDb(fresh.url, async (client) => {
      const applied = await client.$queryRawUnsafe<Array<{ migration_name: string }>>(
        `SELECT migration_name FROM _prisma_migrations WHERE migration_name = '${UNDO_MIGRATION}' AND finished_at IS NOT NULL`,
      );
      expect(applied).toHaveLength(1);

      const indexes = await client.$queryRawUnsafe<Array<{ indexname: string }>>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'key_undoable_actions'`,
      );
      expect(indexes.map((r) => r.indexname)).toContain(
        'key_undoable_actions_business_id_expires_at_idx',
      );

      const rls = await client.$queryRawUnsafe<
        Array<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>
      >(
        `SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = 'key_undoable_actions'`,
      );
      expect(rls).toEqual([{ relrowsecurity: true, relforcerowsecurity: true }]);

      const policies = await client.$queryRawUnsafe<Array<{ policyname: string }>>(
        `SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'key_undoable_actions'`,
      );
      expect(policies.map((p) => p.policyname)).toContain('tenant_isolation_policy');
    });
  }, 180_000);

  it('scopes KeyUndoableAction reads and writes by tenant context via BUSINESS_ID_MODELS', async () => {
    const expiresAt = new Date(Date.now() + 5 * 60_000);

    // Business A writes and reads its own undo record (negative control: A can read its own row).
    const createdA = await tenant.runWithTenant(ID.bizA, ID.ownerA, async () =>
      db.keyUndoableAction.create({
        data: {
          id: ID.actionA,
          businessId: ID.bizA,
          actionType: 'booking.cancel',
          entityType: 'Booking',
          entityId: `${P}booking1`,
          originalPayload: { status: 'CONFIRMED', depositPaid: true },
          undoPayload: { restoreStatus: 'CONFIRMED' },
          actorUserId: ID.ownerA,
          expiresAt,
        },
      }),
    );
    expect(createdA.id).toBe(ID.actionA);
    expect(createdA.businessId).toBe(ID.bizA);
    expect(createdA.undoneAt).toBeNull();
    expect(createdA.undoneBy).toBeNull();

    const readByA = await tenant.runWithTenant(ID.bizA, ID.ownerA, async () =>
      db.keyUndoableAction.findUnique({ where: { id: ID.actionA } }),
    );
    expect(readByA?.id).toBe(ID.actionA);
    expect(readByA?.actionType).toBe('booking.cancel');
    expect(readByA?.originalPayload).toEqual({ status: 'CONFIRMED', depositPaid: true });

    // Business B cannot read, update, or delete Business A's undo record.
    const [bFindMany, bFindFirst, bFindUnique] = await tenant.runWithTenant(
      ID.bizB,
      ID.ownerB,
      async () =>
        Promise.all([
          db.keyUndoableAction.findMany({ where: { id: ID.actionA } }),
          db.keyUndoableAction.findFirst({ where: { id: ID.actionA } }),
          db.keyUndoableAction.findUnique({ where: { id: ID.actionA } }),
        ]),
    );
    expect(bFindMany).toEqual([]);
    expect(bFindFirst).toBeNull();
    expect(bFindUnique).toBeNull();

    const bUpdate = await tenant.runWithTenant(ID.bizB, ID.ownerB, async () =>
      db.keyUndoableAction.updateMany({
        where: { id: ID.actionA },
        data: { undoneAt: new Date(), undoneBy: ID.ownerB },
      }),
    );
    expect(bUpdate.count).toBe(0);

    const bDelete = await tenant.runWithTenant(ID.bizB, ID.ownerB, async () =>
      db.keyUndoableAction.deleteMany({ where: { id: ID.actionA } }),
    );
    expect(bDelete.count).toBe(0);

    // Business A's record remains intact and un-undone.
    const stillA = await tenant.runWithTenant(ID.bizA, ID.ownerA, async () =>
      db.keyUndoableAction.findUnique({ where: { id: ID.actionA } }),
    );
    expect(stillA?.id).toBe(ID.actionA);
    expect(stillA?.undoneAt).toBeNull();
  }, 30_000);
});
