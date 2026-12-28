/**
 * MEM-HONEST-RETRIEVAL:
 * Proves that semantic search and unified memory retrieval distinguish
 * retrieval infrastructure failures (`EMBEDDING_PROVIDER_FAILED`,
 * `INDEX_UNAVAILABLE`) from an empty store (`NO_MATCH`), that the prompt
 * memory block renders an explicit honest status line for each case, and that
 * a STAFF reader's status line is byte-identical whether restricted revenue
 * items were withheld or never existed.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { SemanticMemoryService } from '../ai/semantic-memory.service';
import type { AiUsageService } from '../ai/ai-usage.service';
import { readerSearchOptions } from '../ai/semantic-memory-sight';
import { UnifiedMemoryRetrievalService } from './unified-memory-retrieval.service';
import { KeyCortexPromptContextService } from './key-cortex-prompt-context.service';
import type { KeyCortexContextService } from './key-cortex-context.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { CortexSession } from './key-cortex.types';

const BIZ = 'biz_mhr_1';
const STAFF = 'user_staff_mhr';

function makeSemanticService(opts: {
  embedError?: Error;
  queryRows?: unknown[];
  queryError?: Error;
}) {
  const prisma = {
    client: {
      $queryRaw: opts.queryError
        ? vi.fn().mockRejectedValue(opts.queryError)
        : vi.fn().mockResolvedValue(opts.queryRows ?? []),
    },
  } as unknown as PrismaService;
  const events = { emit: vi.fn() } as unknown as EventEmitter2;
  const aiUsage = {
    trackEmbedding: opts.embedError
      ? vi.fn().mockRejectedValue(opts.embedError)
      : vi.fn().mockResolvedValue([[0.1, 0.2, 0.3]]),
  } as unknown as AiUsageService;

  return new SemanticMemoryService(prisma, events, aiUsage);
}

function makePrismaForRetrieval(aiMemories: Array<Record<string, unknown>> = [], staffWithoutRevenue = false) {
  return {
    client: {
      aiMemory: { findMany: vi.fn().mockResolvedValue(aiMemories) },
      genomeMemoryEvent: { findMany: vi.fn().mockResolvedValue([]) },
      temporalFlowMemory: { findMany: vi.fn().mockResolvedValue([]) },
      cognitionMemory: { findMany: vi.fn().mockResolvedValue([]) },
      cognitiveEvent: { findMany: vi.fn().mockResolvedValue([]) },
      businessEvent: { findMany: vi.fn().mockResolvedValue([]) },
      aiExecutionLog: { findMany: vi.fn().mockResolvedValue([]) },
      cortexActionLog: { findMany: vi.fn().mockResolvedValue([]) },
      keyAgentConfig: { findFirst: vi.fn().mockResolvedValue(null) },
      business: {
        findUnique: vi.fn().mockResolvedValue({ id: BIZ, ownerId: 'user_owner_mhr' }),
        findFirst: vi.fn().mockResolvedValue({ id: BIZ, ownerId: 'user_owner_mhr' }),
      },
      membership: {
        findUnique: vi.fn().mockResolvedValue(
          staffWithoutRevenue
            ? { role: 'STAFF', permissionScopes: { revenue: 'none', crm: 'read' } }
            : { role: 'OWNER', permissionScopes: null },
        ),
        findFirst: vi.fn().mockResolvedValue(
          staffWithoutRevenue
            ? { role: 'STAFF', permissionScopes: { revenue: 'none', crm: 'read' } }
            : { role: 'OWNER', permissionScopes: null },
        ),
      },
    },
  } as unknown as PrismaService;
}

function makeSession(content: string): CortexSession {
  return {
    sessionId: 'sess_mhr',
    businessId: BIZ,
    userId: STAFF,
    messages: [{ role: 'user', content, timestamp: new Date().toISOString() }],
  } as unknown as CortexSession;
}

describe('MEM-HONEST-RETRIEVAL', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('MHR-01: embedding provider failure returns EMBEDDING_PROVIDER_FAILED and renders semantic-unavailable status line distinct from empty store', async () => {
    const semantic = makeSemanticService({
      embedError: new ServiceUnavailableException('Embedding provider not configured'),
    });
    const res = await semantic.searchWithStatus({ businessId: BIZ, query: 'preferred supplier' });
    expect(res.status).toBe('EMBEDDING_PROVIDER_FAILED');
    expect(res.hits).toEqual([]);

    const prisma = makePrismaForRetrieval([]);
    const retrieval = new UnifiedMemoryRetrievalService(prisma, semantic);
    const withStatus = await retrieval.retrieveContextWithStatus(BIZ, {
      query: 'preferred supplier',
      semanticSight: readerSearchOptions(prisma, BIZ, { reader: STAFF, sight: () => true }),
    });
    expect(withStatus.channels).toContainEqual({ channel: 'semanticMemory', status: 'EMBEDDING_PROVIDER_FAILED' });
    expect(withStatus.degradedChannels).toContain('semanticMemory');

    const promptCtx = new KeyCortexPromptContextService(
      {} as KeyCortexContextService,
      retrieval,
      undefined,
      prisma,
    );
    const out = await promptCtx.buildMemoryContext(BIZ, makeSession('preferred supplier'), STAFF);
    expect(out.aiMemory).toBeDefined();
    expect(out.aiMemory).toContain('Semantic search is unavailable; keyword retrieval still ran');
  });

  it('MHR-02: vector index failure returns INDEX_UNAVAILABLE and prompt reports semantic search unavailable while keyword retrieval still ran', async () => {
    const semantic = makeSemanticService({
      queryError: new Error('pgvector extension unavailable'),
    });
    const res = await semantic.searchWithStatus({ businessId: BIZ, query: 'delivery window' });
    expect(res.status).toBe('INDEX_UNAVAILABLE');
    expect(res.hits).toEqual([]);

    const prisma = makePrismaForRetrieval([
      {
        id: 'am_kw_1',
        businessId: BIZ,
        category: 'business',
        key: 'delivery_window',
        value: 'Fridays 9am-12pm',
        confidence: 0.9,
        dataClass: 'GENERAL',
        moduleScope: [],
        createdAt: new Date(),
      },
    ]);
    const retrieval = new UnifiedMemoryRetrievalService(prisma, semantic);
    const promptCtx = new KeyCortexPromptContextService(
      {} as KeyCortexContextService,
      retrieval,
      undefined,
      prisma,
    );
    const out = await promptCtx.buildMemoryContext(BIZ, makeSession('delivery window'), STAFF);
    expect(out.aiMemory).toContain('Semantic search is unavailable; keyword retrieval still ran.');
    expect(out.aiMemory).toContain('Fridays 9am-12pm');
  });

  it('MHR-03: healthy empty store returns NO_MATCH and prompt explicitly says nothing recorded about this', async () => {
    const semantic = makeSemanticService({ queryRows: [] });
    const res = await semantic.searchWithStatus({ businessId: BIZ, query: 'unknown topic' });
    expect(res.status).toBe('NO_MATCH');
    expect(res.hits).toEqual([]);

    const prisma = makePrismaForRetrieval([]);
    const retrieval = new UnifiedMemoryRetrievalService(prisma, semantic);
    const promptCtx = new KeyCortexPromptContextService(
      {} as KeyCortexContextService,
      retrieval,
      undefined,
      prisma,
    );
    const out = await promptCtx.buildMemoryContext(BIZ, makeSession('unknown topic'), STAFF);
    expect(out.aiMemory).toContain('Nothing recorded about this');
    expect(out.aiMemory).not.toContain('Semantic search is unavailable');
  });

  it('MHR-04: STAFF reader without revenue:read sees byte-identical prompt memory block whether revenue memories were withheld or none existed', async () => {
    const semanticEmpty = makeSemanticService({ queryRows: [] });
    const prismaEmpty = makePrismaForRetrieval([], true);
    const retrievalEmpty = new UnifiedMemoryRetrievalService(prismaEmpty, semanticEmpty);
    const promptEmpty = new KeyCortexPromptContextService(
      {} as KeyCortexContextService,
      retrievalEmpty,
      undefined,
      prismaEmpty,
    );
    const blockWithZeroRows = (
      await promptEmpty.buildMemoryContext(BIZ, makeSession('quarterly revenue'), STAFF)
    ).aiMemory;

    const semanticWithheld = makeSemanticService({ queryRows: [] });
    const prismaWithheld = makePrismaForRetrieval(
      [
        {
          id: 'am_rev_1',
          businessId: BIZ,
          category: 'financial',
          key: 'q4_revenue',
          value: 'TTD 950,000 net profit',
          confidence: 0.95,
          dataClass: 'FINANCIAL',
          moduleScope: ['revenue'],
          createdAt: new Date(),
        },
        {
          id: 'am_rev_2',
          businessId: BIZ,
          category: 'document_extraction',
          key: 'invoice_44',
          value: 'TTD 45,000 overdue balance',
          confidence: 0.95,
          dataClass: 'FINANCIAL',
          moduleScope: ['revenue'],
          createdAt: new Date(),
        },
      ],
      true,
    );
    const retrievalWithheld = new UnifiedMemoryRetrievalService(prismaWithheld, semanticWithheld);
    const promptWithheld = new KeyCortexPromptContextService(
      {} as KeyCortexContextService,
      retrievalWithheld,
      undefined,
      prismaWithheld,
    );
    const blockWithWithheldRows = (
      await promptWithheld.buildMemoryContext(BIZ, makeSession('quarterly revenue'), STAFF)
    ).aiMemory;

    expect(blockWithWithheldRows).toBe(blockWithZeroRows);
    expect(blockWithWithheldRows).toContain('Nothing recorded about this');
    expect(blockWithWithheldRows).not.toContain('950,000');
    expect(blockWithWithheldRows).not.toContain('45,000');
  });
});
