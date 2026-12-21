import { describe, it, expect, vi } from 'vitest';
import { SemanticMemoryService } from './semantic-memory.service';
import { MemoryConsolidationService } from '../key-cortex/memory-consolidation.service';
import { KeyCortexCircadianService } from '../key-cortex/key-cortex-circadian.service';
import {
  DELETE_BATCH,
  STALE_OR_DUPLICATE_PREDICATE,
  TEMPORAL_SOURCE_TYPE,
  describeFailure,
  main as runTemporalCleanup,
  parseArgs,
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

  it('MEM-TEMPORAL-EMBED-DEDUP: cleanup CLI parses args, defaults to dry-run, removes duplicates idempotently with --apply, and never logs content or business ids', async () => {
    expect(parseArgs([])).toEqual({ apply: false, businessIds: [] });
    expect(parseArgs(['--apply', '--business=biz_a', '--business=biz_a', '--business=biz_b'])).toEqual({
      apply: true,
      businessIds: ['biz_a', 'biz_b'],
    });
    expect(parseArgs(['--business='])).toEqual({ error: '--business= needs a business id' });
    expect(parseArgs(['--force'])).toEqual({ error: 'unknown argument' });

    // SQL predicate pins temporal_memory scope and retains newest current copy per (business_id, source_id)
    expect(STALE_OR_DUPLICATE_PREDICATE).toContain(`e.source_type = '${TEMPORAL_SOURCE_TYPE}'`);
    expect(STALE_OR_DUPLICATE_PREDICATE).toContain('temporal_flow_memories');
    expect(STALE_OR_DUPLICATE_PREDICATE).toContain('e2.created_at > e.created_at');

    // Dry run: lists stale/duplicate copies by reason and never executes DELETE
    const dryLogs: string[] = [];
    const dryErrors: string[] = [];
    const dryDb = {
      $queryRawUnsafe: vi.fn(async () => [
        { id: 'emb_old_1', reason: 'stale_content' as const },
        { id: 'emb_dup_2', reason: 'duplicate_copy' as const },
        { id: 'emb_gone_3', reason: 'row_gone' as const },
      ]),
      $executeRawUnsafe: vi.fn(async () => 0),
    };
    const dryCode = await runTemporalCleanup(['--business=biz_secret_99'], {
      db: dryDb,
      log: (...a) => dryLogs.push(a.join(' ')),
      error: (...a) => dryErrors.push(a.join(' ')),
    });
    expect(dryCode).toBe(0);
    expect(dryErrors).toEqual([]);
    expect(dryDb.$executeRawUnsafe).not.toHaveBeenCalled();
    expect(dryDb.$queryRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('AND e.business_id = ANY($1::text[])'),
      ['biz_secret_99'],
    );
    const dryOut = dryLogs.join('\n');
    expect(dryOut).toContain('DRY RUN');
    expect(dryOut).toContain('emb_old_1 stale_content');
    expect(dryOut).toContain('emb_dup_2 duplicate_copy');
    expect(dryOut).toContain('emb_gone_3 row_gone');
    expect(dryOut).not.toContain('biz_secret_99');

    // Apply: deletes in batches until 0, and re-running --apply deletes 0 (idempotent)
    let remaining = 2;
    const applyLogs: string[] = [];
    const applyDb = {
      $queryRawUnsafe: vi.fn(async () =>
        remaining > 0
          ? [
              { id: 'emb_old_1', reason: 'stale_content' as const },
              { id: 'emb_dup_2', reason: 'duplicate_copy' as const },
            ]
          : [],
      ),
      $executeRawUnsafe: vi.fn(async (sql: string) => {
        expect(sql).toContain(`LIMIT ${DELETE_BATCH}`);
        expect(sql).toContain(`AND ${STALE_OR_DUPLICATE_PREDICATE}`);
        const n = remaining;
        remaining = 0;
        return n;
      }),
    };
    expect(
      await runTemporalCleanup(['--apply'], {
        db: applyDb,
        log: (...a) => applyLogs.push(a.join(' ')),
        error: () => {},
      }),
    ).toBe(0);
    expect(applyLogs.join('\n')).toMatch(/deleted\s+2/);
    expect(applyDb.$executeRawUnsafe).toHaveBeenCalledTimes(2);

    const rerunLogs: string[] = [];
    expect(
      await runTemporalCleanup(['--apply'], {
        db: applyDb,
        log: (...a) => rerunLogs.push(a.join(' ')),
        error: () => {},
      }),
    ).toBe(0);
    expect(rerunLogs.join('\n')).toMatch(/deleted\s+0/);

    // Error handling: bad args -> exit 2; DB failure -> exit 1 with class + code only (never raw message)
    const errLogs: string[] = [];
    expect(
      await runTemporalCleanup(['--unknown'], {
        db: dryDb,
        log: () => {},
        error: (...a) => errLogs.push(a.join(' ')),
      }),
    ).toBe(2);

    const failErr = Object.assign(new Error('sensitive postgres host detail'), { code: 'P2010' });
    expect(describeFailure(failErr)).toBe('Error (code P2010)');
    const dbErrLogs: string[] = [];
    expect(
      await runTemporalCleanup([], {
        db: {
          $queryRawUnsafe: vi.fn(async () => {
            throw failErr;
          }),
          $executeRawUnsafe: vi.fn(async () => 0),
        },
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
