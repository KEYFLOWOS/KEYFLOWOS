/**
 * V1-72 (RR-MIGRATION-CASH-TARGET) — Isolated additive migration
 * `20261227020000_rr_business_cash_runway_target` adding nullable
 * `businesses.cash_runway_target_months` (`Business.cashRunwayTargetMonths Float?`),
 * approved under owner ruling D-336 (OQ-19: runway months).
 *
 * Proves on real PostgreSQL:
 *  1. Fresh-database `prisma migrate deploy` applies `20261227020000_rr_business_cash_runway_target`
 *     cleanly with zero schema drift on `businesses` and column metadata
 *     (`double precision`, nullable).
 *  2. Existing businesses read `cashRunwayTargetMonths === null` (preserving the 3-month default).
 *  3. Values `6` and `0.5` round-trip through `@keyflow/db` without precision loss, clearing
 *     to `null` round-trips cleanly, and updating business A leaves business B untouched.
 *
 * Fixture prefix: `v72m_` (registered in `apps/server/test/helpers/fixture-prefixes.json`).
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

const P = 'v72m_';
const REPO = path.resolve(__dirname, '../../..');
const CASH_TARGET_MIGRATION = '20261227020000_rr_business_cash_runway_target';

const ID = {
  ownerA: `${P}ownerA`,
  ownerB: `${P}ownerB`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
};

const baseUrl = process.env.DATABASE_URL ?? '';
const createdDbs: string[] = [];

let admin: PrismaClient;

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
  const name = `kf_v72m_${label}_${process.pid}_${createdDbs.length + 1}`;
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
  await client.$executeRawUnsafe(`DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`);
  await client.$executeRawUnsafe(`DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`);
  await client.$executeRawUnsafe(`DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`);
}

beforeAll(async () => {
  expect(baseUrl, 'DATABASE_URL must be set for real-DB migration proof').toBeTruthy();
  admin = new PrismaClient({ datasourceUrl: baseUrl });
  await admin.$connect();

  await cleanupSharedFixtures(admin);

  await admin.user.createMany({
    data: [
      { id: ID.ownerA, email: `${P}owner-a@test.local`, name: 'V72M Owner A' },
      { id: ID.ownerB, email: `${P}owner-b@test.local`, name: 'V72M Owner B' },
    ],
  });
  await admin.business.createMany({
    data: [
      { id: ID.bizA, name: 'V72M Biz A', slug: `${P}biz-a`, ownerId: ID.ownerA },
      { id: ID.bizB, name: 'V72M Biz B', slug: `${P}biz-b`, ownerId: ID.ownerB },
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

describe('V1-72 (RR-MIGRATION-CASH-TARGET): Business.cashRunwayTargetMonths migration', () => {
  it('applies cleanly on a fresh database with zero schema drift on businesses and nullable double precision column', async () => {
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
      `Unexpected schema drift on businesses:\n${diff.output}`,
    ).not.toContain('`businesses`');

    await withDb(fresh.url, async (client) => {
      const applied = await client.$queryRawUnsafe<Array<{ migration_name: string }>>(
        `SELECT migration_name FROM _prisma_migrations WHERE migration_name = '${CASH_TARGET_MIGRATION}' AND finished_at IS NOT NULL`,
      );
      expect(applied).toHaveLength(1);

      const cols = await client.$queryRawUnsafe<
        Array<{ data_type: string; is_nullable: string }>
      >(
        `SELECT data_type, is_nullable
           FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'businesses'
            AND column_name = 'cash_runway_target_months'`,
      );
      expect(cols).toEqual([{ data_type: 'double precision', is_nullable: 'YES' }]);
    });
  }, 180_000);

  it('defaults existing businesses to null, round-trips 6 and 0.5, and isolates business B', async () => {
    const [initialA, initialB] = await Promise.all([
      admin.business.findUnique({
        where: { id: ID.bizA },
        select: { cashRunwayTargetMonths: true },
      }),
      admin.business.findUnique({
        where: { id: ID.bizB },
        select: { cashRunwayTargetMonths: true },
      }),
    ]);
    expect(initialA?.cashRunwayTargetMonths).toBeNull();
    expect(initialB?.cashRunwayTargetMonths).toBeNull();

    // Write 6 on business A and verify business B remains null
    await admin.business.update({
      where: { id: ID.bizA },
      data: { cashRunwayTargetMonths: 6 },
    });
    const [afterSixA, afterSixB] = await Promise.all([
      admin.business.findUnique({
        where: { id: ID.bizA },
        select: { cashRunwayTargetMonths: true },
      }),
      admin.business.findUnique({
        where: { id: ID.bizB },
        select: { cashRunwayTargetMonths: true },
      }),
    ]);
    expect(afterSixA?.cashRunwayTargetMonths).toBe(6);
    expect(afterSixB?.cashRunwayTargetMonths).toBeNull();

    // Write 0.5 on business A and verify fractional round-trip + business B isolation
    await admin.business.update({
      where: { id: ID.bizA },
      data: { cashRunwayTargetMonths: 0.5 },
    });
    const [afterHalfA, afterHalfB] = await Promise.all([
      admin.business.findUnique({
        where: { id: ID.bizA },
        select: { cashRunwayTargetMonths: true },
      }),
      admin.business.findUnique({
        where: { id: ID.bizB },
        select: { cashRunwayTargetMonths: true },
      }),
    ]);
    expect(afterHalfA?.cashRunwayTargetMonths).toBe(0.5);
    expect(afterHalfB?.cashRunwayTargetMonths).toBeNull();

    // Reset back to null
    await admin.business.update({
      where: { id: ID.bizA },
      data: { cashRunwayTargetMonths: null },
    });
    const resetA = await admin.business.findUnique({
      where: { id: ID.bizA },
      select: { cashRunwayTargetMonths: true },
    });
    expect(resetA?.cashRunwayTargetMonths).toBeNull();
  }, 30_000);
});
