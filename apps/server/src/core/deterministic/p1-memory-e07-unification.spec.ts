import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { UnifiedMemoryRetrievalService } from '../../modules/key-cortex/unified-memory-retrieval.service';
import { TemporalFlowMemoryService } from '../../modules/temporal-flow/temporal-flow-memory.service';
import { MemoryConsolidationService } from '../../modules/key-cortex/memory-consolidation.service';
import { SemanticMemoryService } from '../../modules/ai/semantic-memory.service';
import { admitAllSemanticSightForTests } from '../../../test/helpers/semantic-sight.js';

function makeRetrievalPrisma(overrides?: Record<string, unknown>) {
  return {
    client: {
      aiMemory: { findMany: vi.fn().mockResolvedValue([]) },
      genomeMemoryEvent: { findMany: vi.fn().mockResolvedValue([]) },
      temporalFlowMemory: { findMany: vi.fn().mockResolvedValue([]) },
      cognitionMemory: { findMany: vi.fn().mockResolvedValue([]) },
      cognitiveEvent: { findMany: vi.fn().mockResolvedValue([]) },
      businessEvent: { findMany: vi.fn().mockResolvedValue([]) },
      aiExecutionLog: { findMany: vi.fn().mockResolvedValue([]) },
      cortexActionLog: { findMany: vi.fn().mockResolvedValue([]) },
      keyAgentConfig: { findFirst: vi.fn().mockResolvedValue(null) },
      ...overrides,
    },
  };
}

describe('Option B — P1 Product Memory Unification onto Engine E07', () => {
  describe('1. HNSW cosine index & tsvector GIN migration on ai_memory_embeddings', () => {
    it('defines idempotent HNSW vector_cosine_ops and generated tsvector GIN indexes', () => {
      const sqlPath = resolve(
        process.cwd(),
        '../../packages/db/prisma/migrations/20261214020000_memory_embeddings_hnsw_and_tsvector/migration.sql',
      );
      const sql = readFileSync(sqlPath, 'utf8');
      expect(sql).toContain('USING hnsw ("embedding" vector_cosine_ops)');
      expect(sql).toContain('CREATE INDEX IF NOT EXISTS "ai_memory_embeddings_embedding_hnsw_idx"');
      expect(sql).toContain('ADD COLUMN IF NOT EXISTS "search_tsv" tsvector');
      expect(sql).toContain('USING gin ("search_tsv")');
    });
  });

  describe('2. Engine E07 Hybrid BM25 + Vector RRF ranking in UnifiedMemoryRetrievalService', () => {
    it('uses E07_HYBRID_RRF on query turns so an older on-topic memory outranks an off-topic fresh memory', async () => {
      const now = new Date();
      const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
      const prisma = makeRetrievalPrisma({
        aiMemory: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'off_topic_fresh',
              category: 'operations',
              key: 'parking',
              value: 'Staff parking lot repainted last week',
              confidence: 1.0,
              createdAt: now,
            },
            {
              id: 'on_topic_older',
              category: 'operations',
              key: 'vat_filing',
              value: 'Trinidad VAT filing deadline is 25th of each month via BIR e-Tax portal',
              confidence: 0.85,
              createdAt: twoWeeksAgo,
            },
          ]),
        },
      });
      const semantic = {
        search: vi.fn().mockResolvedValue([
          {
            id: 'vec_vat_hit',
            sourceType: 'memory',
            sourceId: 'on_topic_older',
            content: 'BIR VAT filing schedule and deadline reminders',
            similarity: 0.91,
            metadata: { createdAt: twoWeeksAgo.toISOString() },
          },
        ]),
      };

      const svc = new UnifiedMemoryRetrievalService(prisma as never, semantic as never);
      const diag = await svc.retrieveContextWithDiagnostics('biz_tt', {
        query: 'VAT filing deadline BIR',
        semanticSight: admitAllSemanticSightForTests(false),
      });

      expect(diag.rankingEngine).toBe('E07_HYBRID_RRF');
      expect(diag.complete).toBe(true);
      expect(diag.degradedChannels).toEqual([]);
      expect(diag.fragments.length).toBe(3);
      // Both on-topic rows (lexical + vector) MUST outrank the off-topic fresh row
      const offTopicIdx = diag.fragments.findIndex((f) => f.id === 'off_topic_fresh');
      expect(offTopicIdx).toBe(2);
      expect(diag.fragments[0].relevanceScore).toBeGreaterThan(diag.fragments[offTopicIdx].relevanceScore);
    });

    it('preserves P92 zero-confidence lowest-rank invariant even under E07_HYBRID_RRF', async () => {
      const now = new Date();
      const prisma = makeRetrievalPrisma({
        temporalFlowMemory: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'zero_conf_match',
              entityType: 'business',
              entityId: 'biz_tt',
              type: 'pattern',
              content: 'VAT filing deadline',
              confidence: 0,
              createdAt: now,
              metadata: null,
            },
            {
              id: 'pos_conf_match',
              entityType: 'business',
              entityId: 'biz_tt',
              type: 'pattern',
              content: 'VAT filing deadline',
              confidence: 0.8,
              createdAt: now,
              metadata: null,
            },
          ]),
        },
      });

      const svc = new UnifiedMemoryRetrievalService(prisma as never, { search: vi.fn().mockResolvedValue([]) } as never);
      const diag = await svc.retrieveContextWithDiagnostics('biz_tt', {
        query: 'VAT filing deadline',
        sourceTypes: ['temporal_flow_memory'],
      });

      expect(diag.fragments.map((f) => f.id)).toEqual(['pos_conf_match', 'zero_conf_match']);
      expect(diag.fragments[1].relevanceScore).toBe(0);
    });
  });

  describe('3. MEM-HONEST-RETRIEVAL (degradedChannels & complete flag)', () => {
    it('surfaces degraded structured and semantic channels instead of pretending memory is empty', async () => {
      const prisma = makeRetrievalPrisma({
        aiMemory: { findMany: vi.fn().mockRejectedValue(new Error('connection reset')) },
        businessEvent: { findMany: vi.fn().mockRejectedValue(new Error('statement timeout')) },
      });
      const semantic = {
        search: vi.fn().mockRejectedValue(new Error('pgvector index offline')),
      };

      const svc = new UnifiedMemoryRetrievalService(prisma as never, semantic as never);
      const diag = await svc.retrieveContextWithDiagnostics('biz_tt', {
        query: 'overdue invoices',
        semanticSight: admitAllSemanticSightForTests(false),
      });

      expect(diag.complete).toBe(false);
      expect(diag.degradedChannels.map((d) => d.channel).sort()).toEqual([
        'aiMemory',
        'aiMemoryEmbedding',
        'businessEvent',
      ]);
      expect(diag.degradedChannels.find((d) => d.channel === 'aiMemory')?.error).toContain('connection reset');
    });
  });

  describe('4. KeyAgentConfig.memoryScope wiring (business | user | session)', () => {
    it('resolves active KeyAgentConfig.memoryScope and filters fragments strictly for user and session scopes', async () => {
      const now = new Date();
      const prisma = makeRetrievalPrisma({
        keyAgentConfig: {
          findFirst: vi.fn().mockResolvedValue({ memoryScope: 'user' }),
        },
        aiMemory: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'biz_wide', category: 'pref', key: 'currency', value: 'TTD', confidence: 0.9, createdAt: now },
          ]),
        },
        cognitionMemory: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'cog_u1',
              userId: 'user_1',
              roleId: null,
              query: 'schedule',
              recommendation: 'Use morning slots',
              userResponse: 'accepted',
              confidence: 0.9,
              lessonsLearned: [],
              createdAt: now,
              metadata: { sessionId: 'sess_A' },
            },
            {
              id: 'cog_u2',
              userId: 'user_2',
              roleId: null,
              query: 'schedule',
              recommendation: 'Use afternoon slots',
              userResponse: 'accepted',
              confidence: 0.9,
              lessonsLearned: [],
              createdAt: now,
              metadata: { sessionId: 'sess_B' },
            },
          ]),
        },
      });

      const svc = new UnifiedMemoryRetrievalService(prisma as never, { search: vi.fn().mockResolvedValue([]) } as never);

      expect(await svc.resolveAgentMemoryScope('biz_tt')).toBe('user');

      // memoryScope: 'user' returns ONLY user_1's attributed rows (excludes business-wide & user_2)
      const userDiag = await svc.retrieveContextWithDiagnostics('biz_tt', {
        memoryScope: 'user',
        userId: 'user_1',
      });
      expect(userDiag.fragments.map((f) => f.id)).toEqual(['cog_u1']);

      // memoryScope: 'session' returns ONLY sess_B's rows
      const sessionDiag = await svc.retrieveContextWithDiagnostics('biz_tt', {
        memoryScope: 'session',
        sessionId: 'sess_B',
      });
      expect(sessionDiag.fragments.map((f) => f.id)).toEqual(['cog_u2']);

      // Negative control: memoryScope: 'session' without sessionId fails closed
      const missingSession = await svc.retrieveContextWithDiagnostics('biz_tt', {
        memoryScope: 'session',
      });
      expect(missingSession.fragments).toEqual([]);
    });
  });

  describe('5. MEM-TEMPORAL-EMBED-DEDUP (deleteBySource on update & delete)', () => {
    it('deletes stale temporal_memory embeddings on createMemory update, updateMemory, and deleteMemory', async () => {
      const existingRow = {
        id: 'tfm_1',
        businessId: 'biz_1',
        entityType: 'contact',
        entityId: 'c_1',
        type: 'summary',
        content: 'Initial summary',
        sourceEventIds: [],
        sourceModule: 'key_inbox',
        metadata: {},
        confidence: 0.85,
        dataClass: 'GENERAL',
        moduleScope: ['crm'],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const updatedRow = { ...existingRow, content: 'Updated summary', confidence: 0.9 };

      const prisma = {
        client: {
          temporalFlowMemory: {
            findFirst: vi.fn().mockResolvedValue(existingRow),
            update: vi.fn().mockResolvedValue(updatedRow),
            create: vi.fn(),
            deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
          temporalFlowEvent: { findMany: vi.fn().mockResolvedValue([]) },
        },
      };
      const semantic = {
        deleteBySource: vi.fn().mockResolvedValue(1),
        store: vi.fn().mockResolvedValue('tfm_1'),
      };

      const svc = new TemporalFlowMemoryService(prisma as never, semantic as never);

      // 1) createMemory updating existing row deletes old embeddings BEFORE re-embedding
      await svc.createMemory({
        businessId: 'biz_1',
        entityType: 'contact',
        entityId: 'c_1',
        type: 'summary',
        content: 'Updated summary',
        sourceModule: 'key_inbox',
        confidence: 0.9,
      });
      expect(semantic.deleteBySource).toHaveBeenCalledWith('biz_1', 'temporal_memory', 'tfm_1');
      expect(semantic.store).toHaveBeenCalledTimes(1);

      // 2) updateMemory deletes stale embeddings and refreshes embedding
      semantic.deleteBySource.mockClear();
      semantic.store.mockClear();
      await svc.updateMemory('biz_1', 'tfm_1', { content: 'Second update', confidence: 0.92 });
      expect(semantic.deleteBySource).toHaveBeenCalledWith('biz_1', 'temporal_memory', 'tfm_1');
      expect(semantic.store).toHaveBeenCalledTimes(1);

      // 3) deleteMemory deletes orphaned temporal_memory embeddings
      semantic.deleteBySource.mockClear();
      const deleted = await svc.deleteMemory('biz_1', 'tfm_1');
      expect(deleted).toBe(true);
      expect(semantic.deleteBySource).toHaveBeenCalledWith('biz_1', 'temporal_memory', 'tfm_1');
    });

    it('SemanticMemoryService.deleteBySource scopes deletion by businessId, sourceType, and sourceId', async () => {
      const deleteMany = vi.fn().mockResolvedValue({ count: 2 });
      const prisma = { client: { aiMemoryEmbedding: { deleteMany } } };
      const svc = new SemanticMemoryService(prisma as never, { emit: vi.fn() } as never, {} as never);

      const count = await svc.deleteBySource('biz_1', 'temporal_memory', 'tfm_9');
      expect(count).toBe(2);
      expect(deleteMany).toHaveBeenCalledWith({
        where: { businessId: 'biz_1', sourceType: 'temporal_memory', sourceId: 'tfm_9' },
      });

      // Empty parameters fail closed with 0 and never call deleteMany
      deleteMany.mockClear();
      expect(await svc.deleteBySource('', 'temporal_memory', 'tfm_9')).toBe(0);
      expect(deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('6. MEM-CONSOLIDATION-CHECKPOINT (durable IdempotencyKey checkpoint across restarts)', () => {
    it('persists checkpoint to IdempotencyKey and skips duplicate nightly consolidation on a fresh service instance', async () => {
      const checkpoints = new Map<string, { status: string; response: unknown }>();
      const runSpy = vi.fn().mockResolvedValue({
        promoted: 1,
        withdrawn: 0,
        withdrawnCopies: 0,
        conflictsResolved: 0,
      });

      interface IdempotencyKeyLookup {
        where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } };
      }
      interface IdempotencyKeyUpsert extends IdempotencyKeyLookup {
        create: { status: string; response: unknown };
      }

      const prisma = {
        client: {
          business: {
            findMany: vi.fn().mockResolvedValue([{ id: 'biz_1', timezone: 'America/Port_of_Spain' }]),
          },
          idempotencyKey: {
            findUnique: vi.fn().mockImplementation(async ({ where }: IdempotencyKeyLookup) => {
              const k = `${where.businessId_idempotencyKey.businessId}:${where.businessId_idempotencyKey.idempotencyKey}`;
              return checkpoints.get(k) ?? null;
            }),
            upsert: vi.fn().mockImplementation(async ({ where, create }: IdempotencyKeyUpsert) => {
              const k = `${where.businessId_idempotencyKey.businessId}:${where.businessId_idempotencyKey.idempotencyKey}`;
              checkpoints.set(k, { status: create.status, response: create.response });
              return create;
            }),
          },
        },
      };
      const circadian = { isRestingHours: vi.fn().mockReturnValue(true) };
      const nightTimestamp = new Date('2026-12-14T06:00:00Z'); // 02:00 AST

      vi.stubEnv('ENABLE_SCHEDULERS_IN_TEST', '1');
      vi.stubEnv('DISABLE_SCHEDULERS', '');
      vi.stubEnv('KF_DISABLE_SCHEDULERS', '');
      vi.stubEnv('KEY_DISABLED', '');
      vi.stubEnv('KEY_SAFE_MODE', '');
      vi.stubEnv('KEY_CRONS_DISABLED', '');
      vi.stubEnv('PROCESS_ROLE', '');
      try {
        // Instance 1 runs consolidation and writes durable checkpoint
        const svc1 = new MemoryConsolidationService(prisma as never, circadian as never);
        svc1.run = runSpy;
        await svc1.scheduledConsolidation(nightTimestamp);
        expect(runSpy).toHaveBeenCalledTimes(1);
        expect(prisma.client.idempotencyKey.upsert).toHaveBeenCalledTimes(1);

        // Instance 2 (simulating container restart — empty in-memory Map!) sees durable checkpoint and skips!
        const svc2 = new MemoryConsolidationService(prisma as never, circadian as never);
        svc2.run = runSpy;
        await svc2.scheduledConsolidation(nightTimestamp);
        expect(runSpy).toHaveBeenCalledTimes(1);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });
});
