import { describe, it, expect, vi } from 'vitest';
import { SemanticMemoryService } from './semantic-memory.service';
import { MemoryConsolidationService } from '../key-cortex/memory-consolidation.service';
import { KeyCortexCircadianService } from '../key-cortex/key-cortex-circadian.service';
import {
  CANONICAL_TEMPORAL_COPY_SQL,
  CHECK_ALL_BUSINESS_RLS_SQL,
  SET_LOCAL_BUSINESS_RLS_SQL,
  STALE_OR_DUPLICATE_CTE,
  TEMPORAL_SOURCE_TYPE,
  describeFailure,
  main as runTemporalCleanup,
  parseArgs,
  type TemporalCleanupDb,
  type TemporalCleanupTx,
} from '../../../scripts/cleanup-temporal-memory-duplicates';

describe('LC-D56 Lens 1: Memory copy dedup & multi-replica consolidation checkpoint', () => {
  it('MEM-TEMPORAL-EMBED-DEDUP: temporal_memory insert atomically deletes prior copies before inserting', async () => {
    const executedSql: string[] = [];
    const prisma = {
      client: {
        $executeRaw: vi.fn(async (sqlObj: { strings?: readonly string[] }) => {
          executedSql.push((sqlObj?.strings ?? []).join('?'));
          return 1;
        }),
      },
    };
    const events = { emit: vi.fn() };
    const aiUsage = {
      trackEmbedding: vi.fn(async () => [[0.1, 0.2, 0.3]]),
    };

    const service = new SemanticMemoryService(
      prisma as never,
      events as never,
      aiUsage as never,
    );
    await service.store({
      businessId: 'biz_1',
      content: 'Updated temporal summary',
      sourceType: 'temporal_memory',
      sourceId: 'tfm_123',
    });

    expect(executedSql).toHaveLength(1);
    expect(executedSql[0]).toContain('DELETE FROM "ai_memory_embeddings"');
    expect(executedSql[0]).toContain("source_type = 'temporal_memory'");
    expect(executedSql[0]).toContain('INSERT INTO "ai_memory_embeddings"');
  });

  it('MEM-TEMPORAL-EMBED-DEDUP: cleanup CLI parses args, uses canonical temporalCopyOf window CTE, binds strict RLS per business, fails closed on strict all-business RLS, reports anonymized per-tenant counts, and retries after partial batch failure', async () => {
    expect(parseArgs([])).toEqual({ apply: false, businessIds: [] });
    expect(parseArgs(['--apply', '--business=biz_a', '--business=biz_a', '--business=biz_b'])).toEqual({
      apply: true,
      businessIds: ['biz_a', 'biz_b'],
    });
    expect(parseArgs(['--business='])).toEqual({ error: '--business= needs a business id' });
    expect(parseArgs(['--force'])).toEqual({ error: 'unknown argument' });

    // Single-pass CTE matches canonical `<entityType>:<type> — <content>` and ranks current copies via ROW_NUMBER
    expect(CANONICAL_TEMPORAL_COPY_SQL).toBe("(t.entity_type || ':' || t.type || ' — ' || t.content)");
    expect(STALE_OR_DUPLICATE_CTE).toContain(`e.source_type = '${TEMPORAL_SOURCE_TYPE}'`);
    expect(STALE_OR_DUPLICATE_CTE).toContain(CANONICAL_TEMPORAL_COPY_SQL);
    expect(STALE_OR_DUPLICATE_CTE).toContain('ROW_NUMBER() OVER');
    expect(STALE_OR_DUPLICATE_CTE).toContain('PARTITION BY business_id, source_id, is_current');
    expect(STALE_OR_DUPLICATE_CTE).not.toContain('EXISTS (');

    // Helper to wrap a mock tx in $transaction
    const makeDb = (
      onQuery: (sql: string, values: unknown[]) => Promise<unknown>,
    ): TemporalCleanupDb => {
      const tx: TemporalCleanupTx = {
        $queryRawUnsafe: vi.fn(async (sql: string, ...values: unknown[]) => onQuery(sql, values)),
        $executeRawUnsafe: vi.fn(async () => 0),
      };
      return {
        ...tx,
        async $transaction<T>(fn: (t: TemporalCleanupTx) => Promise<T>): Promise<T> {
          return fn(tx);
        },
      };
    };

    // Dry run with two businesses: binds SET LOCAL per business, reports anonymized per-tenant counts, never logs business ids
    const dryQueries: Array<{ sql: string; values: unknown[] }> = [];
    const dryDb = makeDb(async (sql, values) => {
      dryQueries.push({ sql, values });
      if (sql === SET_LOCAL_BUSINESS_RLS_SQL) return [{ set_config: values[0] }];
      if (values[0] === 'biz_secret_alpha') {
        return [
          { id: 'emb_old_1', business_id: 'biz_secret_alpha', reason: 'stale_content' },
          { id: 'emb_dup_2', business_id: 'biz_secret_alpha', reason: 'duplicate_copy' },
        ];
      }
      if (values[0] === 'biz_secret_beta') {
        return [{ id: 'emb_gone_3', business_id: 'biz_secret_beta', reason: 'row_gone' }];
      }
      return [];
    });
    const dryLogs: string[] = [];
    const dryErrors: string[] = [];
    const dryCode = await runTemporalCleanup(
      ['--business=biz_secret_alpha', '--business=biz_secret_beta'],
      {
        db: dryDb,
        log: (...a) => dryLogs.push(a.join(' ')),
        error: (...a) => dryErrors.push(a.join(' ')),
      },
    );
    expect(dryCode).toBe(0);
    expect(dryErrors).toEqual([]);
    expect(dryQueries.filter((q) => q.sql === SET_LOCAL_BUSINESS_RLS_SQL).map((q) => q.values)).toEqual([
      ['biz_secret_alpha'],
      ['biz_secret_beta'],
    ]);
    expect(dryQueries.some((q) => q.sql.includes('DELETE FROM'))).toBe(false);
    const dryOut = dryLogs.join('\n');
    expect(dryOut).toContain('DRY RUN');
    expect(dryOut).toContain('tenant #1');
    expect(dryOut).toContain('total=2 (row_gone=0, stale_content=1, duplicate_copy=1)');
    expect(dryOut).toContain('tenant #2');
    expect(dryOut).toContain('total=1 (row_gone=1, stale_content=0, duplicate_copy=0)');
    expect(dryOut).toContain('emb_old_1 stale_content (tenant #1)');
    expect(dryOut).toContain('emb_gone_3 row_gone (tenant #2)');
    expect(dryOut).not.toContain('biz_secret_alpha');
    expect(dryOut).not.toContain('biz_secret_beta');

    // All-business dry run fails closed when running as a NOBYPASSRLS role with app.rls_strict = 'on'
    const strictRlsErrs: string[] = [];
    const strictRlsDb = makeDb(async (sql) => {
      if (sql === CHECK_ALL_BUSINESS_RLS_SQL) {
        return [{ bypasses_rls: false, rls_strict: 'on', current_business_id: '' }];
      }
      return [];
    });
    expect(
      await runTemporalCleanup([], {
        db: strictRlsDb,
        log: () => {},
        error: (...a) => strictRlsErrs.push(a.join(' ')),
      }),
    ).toBe(1);
    expect(strictRlsErrs.join('\n')).toContain('RLS_ALL_BUSINESS_BLOCKED');
    expect(strictRlsErrs.join('\n')).toContain('--business=<id>');

    // Apply: locks temporal_flow_memories FOR SHARE before deleting, retries cleanly after partial batch failure
    let deleteCall = 0;
    let remainingIds = ['emb_1', 'emb_2', 'emb_3'];
    const sawForShare: boolean[] = [];
    const flakyDb = makeDb(async (sql, values) => {
      if (sql === SET_LOCAL_BUSINESS_RLS_SQL) return [{ set_config: values[0] }];
      if (sql.includes('FOR SHARE')) {
        sawForShare.push(true);
        return [{ id: 'src_1' }];
      }
      if (sql.includes('DELETE FROM ai_memory_embeddings')) {
        deleteCall += 1;
        if (deleteCall === 2) {
          throw Object.assign(new Error('transient deadlock detail'), { code: '40P01' });
        }
        const batch = (values[2] as string[]) ?? [];
        remainingIds = remainingIds.filter((id) => !batch.includes(id));
        return batch.map(() => ({ business_id: 'biz_retry' }));
      }
      if (sql.includes('LIMIT $2')) {
        return remainingIds.slice(0, Number(values[1])).map((id) => ({ id, source_id: 'src_1' }));
      }
      return remainingIds.map((id) => ({ id, business_id: 'biz_retry', reason: 'duplicate_copy' }));
    });

    const partialErrs: string[] = [];
    expect(
      await runTemporalCleanup(['--apply', '--business=biz_retry'], {
        db: flakyDb,
        batchSize: 1,
        log: () => {},
        error: (...a) => partialErrs.push(a.join(' ')),
      }),
    ).toBe(1);
    expect(sawForShare.length).toBeGreaterThan(0);
    expect(remainingIds).toEqual(['emb_2', 'emb_3']); // batch 1 stayed deleted
    expect(partialErrs.join('\n')).toContain('Error (code 40P01)');
    expect(partialErrs.join('\n')).not.toContain('transient deadlock detail');

    // Re-run finishes remaining batches cleanly; third run deletes 0
    const retryLogs: string[] = [];
    expect(
      await runTemporalCleanup(['--apply', '--business=biz_retry'], {
        db: flakyDb,
        batchSize: 1,
        log: (...a) => retryLogs.push(a.join(' ')),
        error: () => {},
      }),
    ).toBe(0);
    expect(remainingIds).toEqual([]);
    expect(retryLogs.join('\n')).toMatch(/deleted\s+2/);

    const idempotentLogs: string[] = [];
    expect(
      await runTemporalCleanup(['--apply', '--business=biz_retry'], {
        db: flakyDb,
        batchSize: 1,
        log: (...a) => idempotentLogs.push(a.join(' ')),
        error: () => {},
      }),
    ).toBe(0);
    expect(idempotentLogs.join('\n')).toMatch(/deleted\s+0/);

    // Error handling: bad args -> exit 2; DB failure -> exit 1 with class + code only (never raw message)
    expect(
      await runTemporalCleanup(['--unknown'], {
        db: dryDb,
        log: () => {},
        error: () => {},
      }),
    ).toBe(2);

    const failErr = Object.assign(new Error('sensitive postgres host detail'), { code: 'P2010' });
    expect(describeFailure(failErr)).toBe('Error (code P2010)');
    const dbErrLogs: string[] = [];
    expect(
      await runTemporalCleanup(['--business=biz_err'], {
        db: makeDb(async () => {
          throw failErr;
        }),
        log: () => {},
        error: (...a) => dbErrLogs.push(a.join(' ')),
      }),
    ).toBe(1);
    expect(dbErrLogs.join('\n')).toContain('Error (code P2010)');
    expect(dbErrLogs.join('\n')).not.toContain('sensitive postgres host detail');
  });

  it('MEM-CONSOLIDATION-CHECKPOINT: two replicas sharing Redis run consolidation once per local day and never run unfiltered aiMemory scan', async () => {
    vi.stubEnv('ENABLE_SCHEDULERS_IN_TEST', '1');
    try {
      const claimedKeys = new Set<string>();
      const sharedRedis = {
        setNx: vi.fn(async (key: string) => {
          if (claimedKeys.has(key)) return false;
          claimedKeys.add(key);
          return true;
        }),
        del: vi.fn(async (key: string) => {
          claimedKeys.delete(key);
          return 1;
        }),
      };

      const aiMemoryFindMany = vi.fn(async (_arg?: unknown) => []);
      const prisma = {
        client: {
          business: {
            findMany: vi.fn(async () => [{ id: 'biz_tt', timezone: 'America/Port_of_Spain' }]),
          },
          aiMemory: {
            findMany: aiMemoryFindMany,
          },
          aiMemoryEmbedding: {
            findMany: vi.fn(async () => []),
          },
          cognitionMemory: {
            findMany: vi.fn(async () => []),
          },
        },
      };
      const circadian = new KeyCortexCircadianService({} as never);
      const replicaA = new MemoryConsolidationService(
        prisma as never,
        circadian as never,
        undefined,
        sharedRedis as never,
      );
      const replicaB = new MemoryConsolidationService(
        prisma as never,
        circadian as never,
        undefined,
        sharedRedis as never,
      );

      const ran: string[] = [];
      const origRunA = replicaA.run.bind(replicaA);
      vi.spyOn(replicaA, 'run').mockImplementation(async (bizId: string) => {
        ran.push(`A:${bizId}`);
        return origRunA(bizId);
      });
      vi.spyOn(replicaB, 'run').mockImplementation(async (bizId: string) => {
        ran.push(`B:${bizId}`);
        return { promoted: 0, withdrawn: 0, withdrawnCopies: 0, conflictsResolved: 0 };
      });

      const night = new Date('2026-08-04T06:00:00Z');
      await replicaA.scheduledConsolidation(night);
      await replicaB.scheduledConsolidation(night);

      expect(ran).toEqual(['A:biz_tt']);
      // Ensure no unfiltered full-table aiMemory.findMany({ where: { businessId } }) occurred
      const unfilteredCalls = aiMemoryFindMany.mock.calls.filter((call) => {
        const arg = call[0] as { where?: Record<string, unknown> } | undefined;
        return arg?.where && Object.keys(arg.where).length === 1 && 'businessId' in arg.where;
      });
      expect(unfilteredCalls).toHaveLength(0);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
