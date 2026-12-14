import { describe, it, expect, vi } from 'vitest';
import { SemanticMemoryService } from './semantic-memory.service';
import { MemoryConsolidationService } from '../key-cortex/memory-consolidation.service';
import { KeyCortexCircadianService } from '../key-cortex/key-cortex-circadian.service';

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
