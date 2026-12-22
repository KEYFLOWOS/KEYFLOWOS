/**
 * MEM-TEMPORAL-EMBED-DEDUP (REAL PostgreSQL integration proof):
 * Verifies `apps/server/scripts/cleanup-temporal-memory-duplicates.ts` against a real
 * PostgreSQL + pgvector database:
 *   1. Retains the single newest canonical `<entityType>:<type> — <content>` copy per
 *      `(business_id, source_id)` (matching `temporalCopyOf`), breaks timestamp ties by
 *      highest `id`, and never lets a newer `stale_content` copy displace an older current copy.
 *   2. Deletes `row_gone` (deleted or cross-tenant source_id), `stale_content` (including raw
 *      unprefixed `t.content` or old text), and `duplicate_copy` rows.
 *   3. Isolates other businesses (`--business=<id>`) and non-`temporal_memory` source types
 *      (`memory`, `document`, `event`).
 *   4. Reports anonymized per-tenant counts (`tenant #1`, `tenant #2`) without printing any
 *      `businessId` or summary content (D-24), and re-runs idempotently with 0 deletes.
 *   5. Retries cleanly after a partial multi-batch failure (committed batches stay deleted;
 *      subsequent `--apply` finishes remaining stale rows).
 *   6. Serializes `--apply` with concurrent `temporal_flow_memories` writers via `FOR SHARE`
 *      and re-evaluates post-lock state so a copy restored before lock acquisition is preserved.
 *   7. Works under strict RLS (`app.rls_strict = 'on'`) when scoped with `--business=<id>`
 *      by binding `app.current_business_id` per tenant transaction.
 *
 * Fixture prefix: `v71q_` (registered in `apps/server/test/helpers/fixture-prefixes.json`).
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';
import { temporalCopyOf } from '../src/modules/ai/semantic-memory-sight';
import {
  main as runTemporalCleanup,
  type TemporalCleanupDb,
  type TemporalCleanupTx,
} from '../scripts/cleanup-temporal-memory-duplicates';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v71q_';

const ID = {
  owner: `${P}owner`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  memPrimary: `${P}mem_primary`,
  memTied: `${P}mem_tied`,
  memOtherBiz: `${P}mem_other_biz`,
  memRace: `${P}mem_race`,
};

const UNIT_VECTOR = Array.from({ length: 1536 }, (_, i) => (i === 0 ? 1 : 0));
const VECTOR_LITERAL = `[${UNIT_VECTOR.join(',')}]`;

let db: any;

async function cleanup() {
  for (const sql of [
    `DELETE FROM ai_memory_embeddings WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM temporal_flow_memories WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch {
      /* best-effort */
    }
  }
}

async function resetFixtures() {
  await db.$executeRawUnsafe(`DELETE FROM ai_memory_embeddings WHERE business_id LIKE ${sqlLikePrefix(P)}`);
  await db.$executeRawUnsafe(`DELETE FROM temporal_flow_memories WHERE business_id LIKE ${sqlLikePrefix(P)}`);
}

async function seedEmbedding(input: {
  id: string;
  businessId: string;
  content: string;
  sourceType?: string;
  sourceId: string;
  createdAt: Date;
}) {
  await db.$executeRawUnsafe(
    `INSERT INTO ai_memory_embeddings (id, business_id, content, source_type, source_id, embedding, created_at)
     VALUES ($1, $2, $3, $4, $5, $6::vector, $7)`,
    input.id,
    input.businessId,
    input.content,
    input.sourceType ?? 'temporal_memory',
    input.sourceId,
    VECTOR_LITERAL,
    input.createdAt,
  );
}

async function remainingEmbeddingIds(businessId: string): Promise<string[]> {
  const rows = (await db.$queryRawUnsafe(
    `SELECT id FROM ai_memory_embeddings WHERE business_id = $1 ORDER BY id`,
    businessId,
  )) as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

beforeAll(async () => {
  const pkg = await import('@keyflow/db');
  db = pkg.db;
  await cleanup();

  await db.user.create({
    data: {
      id: ID.owner,
      email: `${P}owner@example.test`,
      name: 'Temporal Cleanup Owner',
    },
  });
  await db.business.createMany({
    data: [
      { id: ID.bizA, name: 'Temporal Cleanup Biz A', slug: `${P}biz-a`, ownerId: ID.owner },
      { id: ID.bizB, name: 'Temporal Cleanup Biz B', slug: `${P}biz-b`, ownerId: ID.owner },
    ],
  });
}, 30_000);

afterAll(async () => {
  if (db) {
    await cleanup();
  }
}, 30_000);

beforeEach(async () => {
  await resetFixtures();
});

describe('MEM-TEMPORAL-EMBED-DEDUP: PostgreSQL integration proof for cleanup-temporal-memory-duplicates', () => {
  it('retains canonical temporalCopyOf copies, breaks timestamp ties by highest id, deletes stale/orphan/duplicate copies, isolates tenants & source types, reports anonymized per-tenant counts, and reruns idempotently', async () => {
    const primaryRow = {
      id: ID.memPrimary,
      businessId: ID.bizA,
      entityType: 'contact',
      entityId: `${P}c1`,
      type: 'summary',
      content: 'V71Q-PRIMARY-SECRET: prefers afternoon delivery',
      sourceModule: 'crm',
    };
    const tiedRow = {
      id: ID.memTied,
      businessId: ID.bizA,
      entityType: 'channel',
      entityId: `${P}whatsapp`,
      type: 'insight',
      content: 'V71Q-TIED-SECRET: peak inquiries at 4pm',
      sourceModule: 'crm',
    };
    const otherBizRow = {
      id: ID.memOtherBiz,
      businessId: ID.bizB,
      entityType: 'contact',
      entityId: `${P}c2`,
      type: 'summary',
      content: 'V71Q-OTHERBIZ-SECRET: wholesale account',
      sourceModule: 'crm',
    };
    await db.temporalFlowMemory.createMany({
      data: [primaryRow, tiedRow, otherBizRow],
    });

    const primaryCanonical = temporalCopyOf(primaryRow);
    const tiedCanonical = temporalCopyOf(tiedRow);
    const otherCanonical = temporalCopyOf(otherBizRow);

    const t1 = new Date('2026-12-20T10:00:00.000Z');
    const t2 = new Date('2026-12-20T11:00:00.000Z');
    const t3 = new Date('2026-12-20T12:00:00.000Z');

    // Primary row: older duplicate, valid current copy, newer stale copy (must NOT displace current copy!),
    // and raw unprefixed content copy (must be treated as stale_content).
    await seedEmbedding({ id: `${P}e_prim_dup_old`, businessId: ID.bizA, content: primaryCanonical, sourceId: ID.memPrimary, createdAt: t1 });
    await seedEmbedding({ id: `${P}e_prim_current`, businessId: ID.bizA, content: primaryCanonical, sourceId: ID.memPrimary, createdAt: t2 });
    await seedEmbedding({ id: `${P}e_prim_stale_newer`, businessId: ID.bizA, content: 'contact:summary — V71Q-OLD-TEXT', sourceId: ID.memPrimary, createdAt: t3 });
    await seedEmbedding({ id: `${P}e_prim_raw_unprefixed`, businessId: ID.bizA, content: primaryRow.content, sourceId: ID.memPrimary, createdAt: t3 });

    // Timestamp tie on tiedRow: exact same createdAt -> highest id (`_z`) MUST be kept, `_a` deleted
    await seedEmbedding({ id: `${P}e_tied_a`, businessId: ID.bizA, content: tiedCanonical, sourceId: ID.memTied, createdAt: t2 });
    await seedEmbedding({ id: `${P}e_tied_z`, businessId: ID.bizA, content: tiedCanonical, sourceId: ID.memTied, createdAt: t2 });

    // Orphans in bizA: missing source row + copy referencing bizB's row id
    await seedEmbedding({ id: `${P}e_orphan_missing`, businessId: ID.bizA, content: 'contact:summary — V71Q-GONE', sourceId: `${P}mem_deleted`, createdAt: t1 });
    await seedEmbedding({ id: `${P}e_orphan_cross_biz`, businessId: ID.bizA, content: otherCanonical, sourceId: ID.memOtherBiz, createdAt: t1 });

    // Non-temporal embeddings in bizA: MUST NEVER be touched
    await seedEmbedding({ id: `${P}e_non_temporal_doc`, businessId: ID.bizA, content: 'V71Q-DOC-CHUNK', sourceType: 'document', sourceId: `${P}doc:0`, createdAt: t1 });
    await seedEmbedding({ id: `${P}e_non_temporal_mem`, businessId: ID.bizA, content: 'V71Q-AI-MEMORY', sourceType: 'memory', sourceId: `${P}aimem_1`, createdAt: t1 });

    // bizB has 1 valid copy + 1 orphan (isolated from --business=bizA, reported as tenant #2 in multi-tenant dry run)
    await seedEmbedding({ id: `${P}e_bizB_current`, businessId: ID.bizB, content: otherCanonical, sourceId: ID.memOtherBiz, createdAt: t2 });
    await seedEmbedding({ id: `${P}e_bizB_orphan`, businessId: ID.bizB, content: 'contact:summary — V71Q-B-ORPHAN', sourceId: `${P}mem_b_gone`, createdAt: t1 });

    // 1. Multi-tenant DRY RUN reports anonymized per-tenant counts without exposing businessIds or content
    const multiLogs: string[] = [];
    const multiErrs: string[] = [];
    const multiCode = await runTemporalCleanup([`--business=${ID.bizA}`, `--business=${ID.bizB}`], {
      db: db as unknown as TemporalCleanupDb,
      log: (...a) => multiLogs.push(a.join(' ')),
      error: (...a) => multiErrs.push(a.join(' ')),
    });
    expect(multiCode, multiErrs.join('\n')).toBe(0);
    const multiOut = multiLogs.join('\n');
    expect(multiOut).toContain('DRY RUN');
    expect(multiOut).toContain('tenant #1');
    expect(multiOut).toContain('total=6 (row_gone=2, stale_content=2, duplicate_copy=2)');
    expect(multiOut).toContain('tenant #2');
    expect(multiOut).toContain('total=1 (row_gone=1, stale_content=0, duplicate_copy=0)');
    expect(multiOut).toMatch(/would_delete\s+7\b/);
    expect(multiOut).not.toContain(ID.bizA);
    expect(multiOut).not.toContain(ID.bizB);
    expect(multiOut).not.toMatch(/V71Q-/);
    // Dry run deletes nothing
    expect(await remainingEmbeddingIds(ID.bizA)).toHaveLength(10);
    expect(await remainingEmbeddingIds(ID.bizB)).toHaveLength(2);

    // 2. Scoped --apply on bizA deletes ONLY bizA's 6 stale/duplicate temporal copies; bizB untouched
    const applyLogs: string[] = [];
    const applyErrs: string[] = [];
    const applyCode = await runTemporalCleanup(['--apply', `--business=${ID.bizA}`], {
      db: db as unknown as TemporalCleanupDb,
      log: (...a) => applyLogs.push(a.join(' ')),
      error: (...a) => applyErrs.push(a.join(' ')),
    });
    expect(applyCode, applyErrs.join('\n')).toBe(0);
    expect(applyLogs.join('\n')).toMatch(/deleted\s+6\b/);
    expect(applyLogs.join('\n')).not.toContain(ID.bizA);

    expect(await remainingEmbeddingIds(ID.bizA)).toEqual(
      [
        `${P}e_non_temporal_doc`,
        `${P}e_non_temporal_mem`,
        `${P}e_prim_current`,
        `${P}e_tied_z`,
      ].sort(),
    );
    expect(await remainingEmbeddingIds(ID.bizB)).toEqual(
      [`${P}e_bizB_current`, `${P}e_bizB_orphan`].sort(),
    );

    // 3. Re-running --apply on bizA is idempotent (0 deleted)
    const rerunLogs: string[] = [];
    expect(
      await runTemporalCleanup(['--apply', `--business=${ID.bizA}`], {
        db: db as unknown as TemporalCleanupDb,
        log: (...a) => rerunLogs.push(a.join(' ')),
        error: () => {},
      }),
    ).toBe(0);
    expect(rerunLogs.join('\n')).toMatch(/deleted\s+0\b/);
  }, 60_000);

  it('recovers cleanly on retry after a partial multi-batch failure', async () => {
    const row = {
      id: ID.memPrimary,
      businessId: ID.bizA,
      entityType: 'contact',
      entityId: `${P}c_batch`,
      type: 'summary',
      content: 'current summary text',
      sourceModule: 'crm',
    };
    await db.temporalFlowMemory.create({ data: row });
    const canonical = temporalCopyOf(row);
    const t = new Date('2026-12-20T12:00:00.000Z');

    await seedEmbedding({ id: `${P}e_b_keep`, businessId: ID.bizA, content: canonical, sourceId: ID.memPrimary, createdAt: new Date(t.getTime() + 5_000) });
    await seedEmbedding({ id: `${P}e_b_dup1`, businessId: ID.bizA, content: canonical, sourceId: ID.memPrimary, createdAt: t });
    await seedEmbedding({ id: `${P}e_b_dup2`, businessId: ID.bizA, content: canonical, sourceId: ID.memPrimary, createdAt: new Date(t.getTime() + 1_000) });
    await seedEmbedding({ id: `${P}e_b_dup3`, businessId: ID.bizA, content: canonical, sourceId: ID.memPrimary, createdAt: new Date(t.getTime() + 2_000) });

    // Wrap the real Postgres client so the 2nd DELETE batch fails while batch 1 commits
    let deleteAttempts = 0;
    const flakyRealDb: TemporalCleanupDb = {
      $queryRawUnsafe: (q, ...v) => db.$queryRawUnsafe(q, ...v),
      $executeRawUnsafe: (q, ...v) => db.$executeRawUnsafe(q, ...v),
      $transaction: async <T>(fn: (tx: TemporalCleanupTx) => Promise<T>): Promise<T> =>
        db.$transaction(async (realTx: TemporalCleanupTx) => {
          const wrappedTx: TemporalCleanupTx = {
            $executeRawUnsafe: (q, ...v) => realTx.$executeRawUnsafe(q, ...v),
            $queryRawUnsafe: async (q, ...v) => {
              if (q.includes('DELETE FROM ai_memory_embeddings')) {
                deleteAttempts += 1;
                if (deleteAttempts === 2) {
                  throw Object.assign(new Error('simulated mid-run disconnect'), { code: '57P01' });
                }
              }
              return realTx.$queryRawUnsafe(q, ...v);
            },
          };
          return fn(wrappedTx);
        }),
    };

    const errs: string[] = [];
    const firstCode = await runTemporalCleanup(['--apply', `--business=${ID.bizA}`], {
      db: flakyRealDb,
      batchSize: 1,
      log: () => {},
      error: (...a) => errs.push(a.join(' ')),
    });
    expect(firstCode).toBe(1);
    expect(errs.join('\n')).toContain('Error (code 57P01)');
    // Batch 1 committed -> 1 deleted, 3 rows remain (keep + 2 duplicates)
    expect(await remainingEmbeddingIds(ID.bizA)).toHaveLength(3);

    // Retry finishes the remaining 2 duplicates cleanly
    const retryLogs: string[] = [];
    const secondCode = await runTemporalCleanup(['--apply', `--business=${ID.bizA}`], {
      db: db as unknown as TemporalCleanupDb,
      batchSize: 1,
      log: (...a) => retryLogs.push(a.join(' ')),
      error: () => {},
    });
    expect(secondCode).toBe(0);
    expect(retryLogs.join('\n')).toMatch(/deleted\s+2\b/);
    expect(await remainingEmbeddingIds(ID.bizA)).toEqual([`${P}e_b_keep`]);
  }, 60_000);

  it('serializes --apply via FOR SHARE and preserves a copy restored by a concurrent writer before the lock is granted', async () => {
    const restoredContent = 'restored summary version';
    const temporaryContent = 'temporary overwritten version';
    const row = {
      id: ID.memRace,
      businessId: ID.bizA,
      entityType: 'contact',
      entityId: `${P}c_race`,
      type: 'summary',
      content: temporaryContent,
      sourceModule: 'crm',
    };
    await db.temporalFlowMemory.create({ data: row });

    const restoredCanonical = temporalCopyOf({ ...row, content: restoredContent });
    const t1 = new Date('2026-12-20T10:00:00.000Z');
    // Currently stale relative to temporaryContent, but will become the ONLY current copy
    // once the concurrent writer commits its restore to restoredContent.
    await seedEmbedding({
      id: `${P}e_race_restored`,
      businessId: ID.bizA,
      content: restoredCanonical,
      sourceId: ID.memRace,
      createdAt: t1,
    });

    // Hold a FOR UPDATE lock on the temporal_flow_memories row in a concurrent transaction,
    // update its content back to restoredContent, then release after cleanup begins waiting on FOR SHARE.
    let writerLocked!: () => void;
    const writerHasLock = new Promise<void>((resolve) => {
      writerLocked = resolve;
    });
    let releaseWriter!: () => void;
    const letWriterCommit = new Promise<void>((resolve) => {
      releaseWriter = resolve;
    });

    const writerDone = db.$transaction(async (tx: TemporalCleanupTx) => {
      await tx.$queryRawUnsafe(
        `SELECT id FROM temporal_flow_memories WHERE id = $1 AND business_id = $2 FOR UPDATE`,
        ID.memRace,
        ID.bizA,
      );
      await tx.$executeRawUnsafe(
        `UPDATE temporal_flow_memories SET content = $1 WHERE id = $2 AND business_id = $3`,
        restoredContent,
        ID.memRace,
        ID.bizA,
      );
      writerLocked();
      await letWriterCommit;
    });

    await writerHasLock;

    // Intercept FOR SHARE arrival so we release the writer right as cleanup reaches the lock wait
    const raceDb: TemporalCleanupDb = {
      $queryRawUnsafe: (q, ...v) => db.$queryRawUnsafe(q, ...v),
      $executeRawUnsafe: (q, ...v) => db.$executeRawUnsafe(q, ...v),
      $transaction: async <T>(fn: (tx: TemporalCleanupTx) => Promise<T>): Promise<T> =>
        db.$transaction(async (realTx: TemporalCleanupTx) => {
          const wrappedTx: TemporalCleanupTx = {
            $executeRawUnsafe: (q, ...v) => realTx.$executeRawUnsafe(q, ...v),
            $queryRawUnsafe: async (q, ...v) => {
              if (q.includes('FOR SHARE')) {
                setTimeout(() => releaseWriter(), 75);
              }
              return realTx.$queryRawUnsafe(q, ...v);
            },
          };
          return fn(wrappedTx);
        }),
    };

    const logs: string[] = [];
    const code = await runTemporalCleanup(['--apply', `--business=${ID.bizA}`], {
      db: raceDb,
      log: (...a) => logs.push(a.join(' ')),
      error: () => {},
    });
    await writerDone;

    expect(code).toBe(0);
    // Because cleanup locked FOR SHARE and re-evaluated post-lock, the restored copy was NOT deleted!
    expect(logs.join('\n')).toMatch(/deleted\s+0\b/);
    expect(await remainingEmbeddingIds(ID.bizA)).toEqual([`${P}e_race_restored`]);
  }, 60_000);

  it('enforces real NOBYPASSRLS strict RLS: refuses all-business runs (exit 1) and cleans --business=<id> by binding app.current_business_id', async () => {
    const rowA = {
      id: ID.memPrimary,
      businessId: ID.bizA,
      entityType: 'contact',
      entityId: `${P}c_rls`,
      type: 'summary',
      content: 'strict rls current summary',
      sourceModule: 'crm',
    };
    const rowB = {
      id: ID.memOtherBiz,
      businessId: ID.bizB,
      entityType: 'contact',
      entityId: `${P}c_rls_b`,
      type: 'summary',
      content: 'strict rls other tenant summary',
      sourceModule: 'crm',
    };
    await db.temporalFlowMemory.createMany({ data: [rowA, rowB] });
    const canonicalA = temporalCopyOf(rowA);
    const t = new Date('2026-12-20T12:00:00.000Z');
    await seedEmbedding({ id: `${P}e_rls_keep`, businessId: ID.bizA, content: canonicalA, sourceId: ID.memPrimary, createdAt: new Date(t.getTime() + 1_000) });
    await seedEmbedding({ id: `${P}e_rls_stale`, businessId: ID.bizA, content: 'contact:summary — stale', sourceId: ID.memPrimary, createdAt: t });
    await seedEmbedding({ id: `${P}e_rls_b_orphan`, businessId: ID.bizB, content: 'contact:summary — orphan', sourceId: `${P}gone_b`, createdAt: t });

    const rlsRole = `${P}rls_app`;
    await db.$executeRawUnsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${rlsRole}') THEN
          CREATE ROLE ${rlsRole} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        END IF;
      END $$;
    `);
    await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ${rlsRole}`);
    await db.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON temporal_flow_memories, ai_memory_embeddings TO ${rlsRole}`);

    try {
      // Simulate production `keyflow_app` connection: NOBYPASSRLS role + app.rls_strict = 'on'
      const strictAppRoleDb: TemporalCleanupDb = {
        $queryRawUnsafe: (q, ...v) => db.$queryRawUnsafe(q, ...v),
        $executeRawUnsafe: (q, ...v) => db.$executeRawUnsafe(q, ...v),
        $transaction: async <T>(fn: (tx: TemporalCleanupTx) => Promise<T>): Promise<T> =>
          db.$transaction(async (realTx: TemporalCleanupTx) => {
            await realTx.$executeRawUnsafe(`SET LOCAL ROLE ${rlsRole}`);
            await realTx.$queryRawUnsafe(`SELECT set_config('app.rls_strict', 'on', true)`);
            return fn(realTx);
          }),
      };

      // Negative control: without app.current_business_id, kernel RLS hides every row from the NOBYPASSRLS role
      const hiddenCount = await strictAppRoleDb.$transaction(async (tx) => {
        const rows = (await tx.$queryRawUnsafe(
          `SELECT count(*)::int AS cnt FROM ai_memory_embeddings WHERE id LIKE ${sqlLikePrefix(P)}`,
        )) as Array<{ cnt: number }>;
        return rows[0]?.cnt ?? -1;
      });
      expect(hiddenCount).toBe(0);

      // All-business run MUST fail closed with RLS_ALL_BUSINESS_BLOCKED instead of silently reporting 0
      const allBizErrs: string[] = [];
      const allBizCode = await runTemporalCleanup([], {
        db: strictAppRoleDb,
        log: () => {},
        error: (...a) => allBizErrs.push(a.join(' ')),
      });
      expect(allBizCode).toBe(1);
      expect(allBizErrs.join('\n')).toContain('RLS_ALL_BUSINESS_BLOCKED');

      // Tenant-scoped --business=<bizA> binds app.current_business_id and cleans bizA while bizB stays untouched
      const logs: string[] = [];
      const errs: string[] = [];
      const code = await runTemporalCleanup(['--apply', `--business=${ID.bizA}`], {
        db: strictAppRoleDb,
        log: (...a) => logs.push(a.join(' ')),
        error: (...a) => errs.push(a.join(' ')),
      });
      expect(code, errs.join('\n')).toBe(0);
      expect(logs.join('\n')).toMatch(/deleted\s+1\b/);
      expect(await remainingEmbeddingIds(ID.bizA)).toEqual([`${P}e_rls_keep`]);
      expect(await remainingEmbeddingIds(ID.bizB)).toEqual([`${P}e_rls_b_orphan`]);
    } finally {
      await db.$executeRawUnsafe(`REVOKE ALL ON temporal_flow_memories, ai_memory_embeddings FROM ${rlsRole}`);
      await db.$executeRawUnsafe(`REVOKE USAGE ON SCHEMA public FROM ${rlsRole}`);
      await db.$executeRawUnsafe(`DROP ROLE IF EXISTS ${rlsRole}`);
    }
  }, 60_000);
});
