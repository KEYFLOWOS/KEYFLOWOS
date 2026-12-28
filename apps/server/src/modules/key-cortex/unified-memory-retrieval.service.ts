import { logNonFatalError } from '../../core/observability/non-fatal-error';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { SemanticMemoryService, aiMemoryWithoutSettings } from '../ai/semantic-memory.service';
import { DOCUMENT_EXTRACTION_CATEGORY } from '../ai/ai-memory.service';
import { KEY_OBSERVATION_SOURCE } from './key-cortex-event.service';
import { MEMORY_CLASS_METADATA_KEY } from './unified-memory.types';
import type { MemoryChannelDiagnostic, MemoryChannelDegradation, MemoryClassFragmentMeta, MemoryFragment, MemoryReaderContext, MemoryRetrievalDiagnostics, MemoryRetrievalOptions, MemoryRetrievalWithStatusResult, MemorySourceType } from './unified-memory.types';
import { assertTenantScopedRows, fuseReciprocalRank, rankByBm25, type RankedSearchHit } from '@keyflow/shared';
import { buildDbMemoryClassPreFilter, buildDbNonSecretPreFilter, classifyAiMemoryForRead, classifyTemporalMemoryForRead, evaluateMemoryClassAccess, fetchProjectedBatch, getMemoryClassReadMode, type ReadMemoryClassification } from './memory-class-read-projection';
import type { TemporalEventProvenance } from '../ai/memory-classification';
import type { RawMemoryRow, UnifiedMemoryRetrievalHost } from './delegates/memory-retrieval-helpers';
import { MemoryRetrievalFilterDelegate } from './delegates/memory-retrieval-filter.delegate';
import { MemoryRetrievalPipelineDelegate } from './delegates/memory-retrieval-pipeline.delegate';

/**
 * Single retrieval layer over all KEY memory stores.
 *
 * Hides the fragmentation between:
 *  - AiMemory / AiMemoryEmbedding (preferences, facts, semantic search)
 *  - GenomeMemoryEvent (recommendation/experiment/action outcomes)
 *  - TemporalFlowMemory (timeline summaries and patterns)
 *  - CognitionMemory (per-query learning)
 *
 * Returns a ranked list of normalized MemoryFragments for the reasoning engine.
 */
@Injectable()
export class UnifiedMemoryRetrievalService {
  private readonly logger = new Logger(UnifiedMemoryRetrievalService.name);
  /** Recency half-life in days. */
  private readonly RECENCY_HALF_LIFE_DAYS = 30;
  private readonly DECAY_CUTOFF_DAYS = 90;

  constructor(
    private readonly prisma: PrismaService,
    private readonly semanticMemory: SemanticMemoryService,
  ) {}

  private _filterDelegate?: MemoryRetrievalFilterDelegate;
  private get filterDelegate(): MemoryRetrievalFilterDelegate {
    return (this._filterDelegate ??= new MemoryRetrievalFilterDelegate(this as unknown as UnifiedMemoryRetrievalHost));
  }

  private _pipelineDelegate?: MemoryRetrievalPipelineDelegate;
  private get pipelineDelegate(): MemoryRetrievalPipelineDelegate {
    return (this._pipelineDelegate ??= new MemoryRetrievalPipelineDelegate(this as unknown as UnifiedMemoryRetrievalHost));
  }

  /**
   * Resolves the active agent's configured `KeyAgentConfig.memoryScope` (`business | user | session`),
   * defaulting to `'business'` when no active config is present.
   */
  async resolveAgentMemoryScope(businessId: string): Promise<'business' | 'user' | 'session'> {
    const repo = (this.prisma.client as any)?.keyAgentConfig;
    if (typeof repo?.findFirst !== 'function') return 'business';
    try {
      const cfg = await repo.findFirst({
        where: { businessId, deletedAt: null, status: 'ACTIVE' },
        select: { memoryScope: true },
        orderBy: { updatedAt: 'desc' },
      });
      if (cfg?.memoryScope === 'user' || cfg?.memoryScope === 'session' || cfg?.memoryScope === 'business') {
        return cfg.memoryScope;
      }
      return 'business';
    } catch (__nfErr) { logNonFatalError('unified-memory-retrieval.service', __nfErr);
      return 'business';
    }
  }

  async retrieveContext(
    businessId: string,
    options: MemoryRetrievalOptions = {},
  ): Promise<MemoryFragment[]> {
    const result = await this.retrieveContextCore(businessId, options);
    return result.fragments;
  }

  /**
   * MEM-HONEST-RETRIEVAL (LC-D56 Lens 1 — Korsakoff outage guard):
   * Returns ranked fragments alongside per-channel infrastructure health
   * (`OK` | `NO_MATCH` | `UNAVAILABLE`) so callers distinguish empty stores
   * from failing dependencies without ever exposing policy-withheld counts.
   */
  async retrieveContextWithStatus(
    businessId: string,
    options: MemoryRetrievalOptions = {},
  ): Promise<MemoryRetrievalWithStatusResult> {
    const result = await this.retrieveContextCore(businessId, options);
    return {
      fragments: result.fragments,
      channels: result.channels,
      degradedChannels: result.channels
        .filter(
          (c) =>
            c.status === 'UNAVAILABLE' ||
            c.status === 'TIMEOUT' ||
            c.status === 'INDEX_UNAVAILABLE' ||
            c.status === 'EMBEDDING_PROVIDER_FAILED',
        )
        .map((c) => c.channel),
    };
  }

  /**
   * MEM-HONEST-RETRIEVAL + Engine E07 (CCA-011) Hybrid BM25 + Vector RRF Retrieval:
   *  - Surfacing `degradedChannels` and `complete: degradedChannels.length === 0` so callers
   *    can distinguish an empty memory store from a failing store channel.
   *  - Enforcing `MEM-CLASS-READ` AND `memoryScope` (`business | user | session`) BEFORE ranking
   *    and BEFORE slicing so withheld items never affect rank, score, count, or top-K slots.
   *  - Ranking query-bearing retrievals with Engine E07 (`assertTenantScopedRows`, `rankByBm25`,
   *    `fuseReciprocalRank`) so topical matches deterministically outrank off-topic fresh rows.
   */
  async retrieveContextWithDiagnostics(
    businessId: string,
    options: MemoryRetrievalOptions = {},
  ): Promise<MemoryRetrievalDiagnostics> {
    const result = await this.retrieveContextCore(businessId, options);
    return {
      fragments: result.fragments,
      degradedChannels: result.degradedDetails,
      complete: result.degradedDetails.length === 0,
      rankingEngine: result.rankingEngine,
    };
  }
  private async retrieveContextCore(businessId: string, options: MemoryRetrievalOptions = {}): Promise<{
    fragments: MemoryFragment[];
    channels: MemoryChannelDiagnostic[];
    degradedDetails: MemoryChannelDegradation[];
    rankingEngine: 'E07_HYBRID_RRF' | 'RECENCY_CONFIDENCE';
  }> {
    const limit = options.limit ?? 20;
    const now = Date.now();
    const halfLifeMs = this.RECENCY_HALF_LIFE_DAYS * 24 * 60 * 60 * 1000;
    const channelDiagnostics: MemoryChannelDiagnostic[] = [];
    const degradedChannels: MemoryChannelDegradation[] = [];

    const [structuredRows, semanticRows] = await Promise.all([
      this.loadStructuredMemory(businessId, options, channelDiagnostics, degradedChannels),
      options.query ? this.loadSemanticMemory(businessId, options.query, options, channelDiagnostics, degradedChannels) : [],
    ]);

    const combinedRows = [...structuredRows, ...semanticRows];
    // MEM-CLASS-READ (P137, design 6.1): filter BEFORE ranking and BEFORE any count/slice so a
    // withheld item changes nothing a reader sees (not rank, not score, not count, not top-K slot).
    const sightFilteredRows = await this.filterRowsBeforeRank(businessId, combinedRows, options.readerContext);

    // KeyAgentConfig.memoryScope enforcement (`business | user | session`) BEFORE ranking/slicing.
    const memoryScope = options.memoryScope ?? 'business';
    const allRows = this.filterRowsByMemoryScope(sightFilteredRows, memoryScope, options);

    // Engine E07 (CCA-011): Hybrid BM25 + Vector RRF ranking when a query is present.
    const trimmedQuery = typeof options.query === 'string' ? options.query.trim() : '';
    const useE07Hybrid = trimmedQuery.length > 0 && allRows.length > 0;
    const rrfNormalized = new Map<string, number>();
    const rowDocKey = (row: RawMemoryRow, idx: number): string => `${row.sourceType ?? 'unknown'}:${row.id}:${idx}`;

    if (useE07Hybrid) {
      // KF-DIS-MEM-001: Preserve each row's actual DB `businessId` whenever present so
      // `assertTenantScopedRows` is a genuine cross-tenant barrier rather than a tautological no-op.
      const docs = allRows.map((row, idx) => ({
        id: rowDocKey(row, idx),
        businessId: row.businessId ?? businessId,
        text: `${this.extractTitle(row)} ${this.extractContent(row)}`,
      }));
      assertTenantScopedRows(businessId, docs);

      const lexicalHits = rankByBm25({
        businessId,
        query: trimmedQuery,
        documents: docs,
        limit: docs.length,
      });

      const vectorCandidates = allRows
        .map((row, idx) => ({
          id: rowDocKey(row, idx),
          similarity: typeof row.similarity === 'number' && Number.isFinite(row.similarity) ? row.similarity : null,
        }))
        .filter((c): c is { id: string; similarity: number } => c.similarity !== null)
        .sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id));

      const vectorHits: RankedSearchHit[] = vectorCandidates.map((c, idx) => ({
        id: c.id,
        businessId,
        score: c.similarity,
        rank: idx + 1,
      }));

      const fused = fuseReciprocalRank({
        businessId,
        lexicalHits,
        vectorHits,
        k: 60,
        lexicalWeight: 1.0,
        vectorWeight: 1.0,
        limit: docs.length,
      });

      const maxRrf = fused.reduce((max, h) => (h.rrfScore > max ? h.rrfScore : max), 0);
      if (maxRrf > 0) {
        for (const hit of fused) {
          rrfNormalized.set(hit.id, hit.rrfScore / maxRrf);
        }
      }
    }

    const decayCutoffMs = this.DECAY_CUTOFF_DAYS * 24 * 60 * 60 * 1000;

    const fragments = allRows.map((row, idx) => {
      const sourceType = row.sourceType as MemorySourceType;
      const ageMs = now - new Date(row.createdAt).getTime();
      let recencyScore = Math.exp(-ageMs / halfLifeMs);
      if (ageMs > decayCutoffMs) {
        recencyScore *= 0.8;
      }
      // P92 (MEM-EXPIRED-NOT-SERVED): distinguish explicit confidence <= 0 (scores 0, lowest) from missing/unscored (0.5),
      // preserving `confidence * 0.5 + 0.5` (> 0.5) for all positive-confidence rows.
      const isZeroConfidence =
        typeof row.confidence === 'number' && Number.isFinite(row.confidence) && row.confidence <= 0;
      const baseRelevance =
        row.similarity ??
        (typeof row.confidence === 'number' && Number.isFinite(row.confidence)
          ? isZeroConfidence
            ? 0
            : row.confidence * 0.5 + 0.5
          : 0.5);

      let relevanceScore = baseRelevance;
      if (useE07Hybrid) {
        if (isZeroConfidence) {
          relevanceScore = 0;
        } else {
          const rrf = rrfNormalized.get(rowDocKey(row, idx));
          if (rrf !== undefined) {
            // Topical E07 RRF hit: maps cleanly into (0.55, 1.0] ordered strictly by RRF fusion.
            relevanceScore = Number((0.55 + 0.45 * rrf).toFixed(6));
          } else {
            // Query-bearing turn but row matched neither BM25 nor vector channel: demote below topical hits.
            relevanceScore = Number((baseRelevance * 0.25).toFixed(6));
          }
        }
      }

      const sourceWeight = this.sourceWeight(sourceType);
      let rankScore = useE07Hybrid
        ? relevanceScore * 0.65 + recencyScore * 0.2 + sourceWeight * 0.15
        : relevanceScore * 0.45 + recencyScore * 0.35 + sourceWeight * 0.2;

      if (options.entityId && (row.entityId ?? row.sourceEntityId) === options.entityId) {
        rankScore *= 1.2;
      }

      return {
        id: row.id,
        sourceType,
        title: this.extractTitle(row),
        content: this.extractContent(row),
        timestamp: new Date(row.createdAt),
        confidence: row.confidence ?? 0.5,
        relevanceScore,
        recencyScore,
        rankScore,
        entityId: row.entityId ?? row.sourceEntityId ?? null,
        entityType: row.entityType ?? null,
        metadata: this.safeMetadata(row.metadata),
      } as MemoryFragment;
    });

    const filtered = fragments.filter((f) => {
      if (options.sourceTypes && !options.sourceTypes.includes(f.sourceType)) return false;
      if (options.entityId && f.entityId !== options.entityId) return false;
      if (options.entityType && f.entityType !== options.entityType) return false;
      if (options.minRankScore && f.rankScore < options.minRankScore) return false;
      return true;
    });

    filtered.sort((a, b) => b.rankScore - a.rankScore);

    return {
      fragments: filtered.slice(0, limit),
      channels: channelDiagnostics,
      degradedDetails: degradedChannels,
      rankingEngine: useE07Hybrid ? 'E07_HYBRID_RRF' : 'RECENCY_CONFIDENCE',
    };
  }
  private filterRowsByMemoryScope(rows: RawMemoryRow[], scope: 'business' | 'user' | 'session', options: MemoryRetrievalOptions): RawMemoryRow[] {
    return this.filterDelegate.filterRowsByMemoryScope(rows, scope, options);
  }

  private async loadStructuredMemory(
    businessId: string,
    options: MemoryRetrievalOptions,
    channelDiagnostics?: MemoryChannelDiagnostic[],
    degradedChannels?: MemoryChannelDegradation[],
  ): Promise<RawMemoryRow[]> {
    const since = options.boostRecency !== false ? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) : undefined;
    const whereBase: any = { businessId };
    if (since) whereBase.createdAt = { gte: since };
    // FU-MEMORY-COPIES-REWRITE review SEC-FUMCR-2: not the settings rows (the owner's AI preferences with the BYOK keys'
    // ciphertext, the routing table, the autonomy settings): configuration, not memory, for no prompt.
    // MEM-DOC-EXTRACTION-SIGHT (D-234): nor the document extractions, unless the read asks for them (a reader with
    // revenue read): unread, a withheld extraction takes no place in the take or the ranked limit below.
    const settingsFree = aiMemoryWithoutSettings();
    // MEM-PATTERNS-SIGHT (D-100, D-234): nor the behavioural patterns, when the read says so (a reader who may not read
    // every pattern): unread, a withheld pattern takes no place in the take or the ranked limit either.
    const unreadCategories = [
      ...settingsFree.notIn,
      ...(options.documentExtractions === true ? [] : [DOCUMENT_EXTRACTION_CATEGORY]),
      ...(options.aiMemoryPatterns === false ? ['patterns'] : []),
    ];
    const readerCtx = options.readerContext;
    const classMode = getMemoryClassReadMode();
    const applyDbPreFilter = Boolean(readerCtx) && classMode === 'ACTIVE';
    const classPreFilter = applyDbPreFilter
      ? buildDbMemoryClassPreFilter(readerCtx!)
      : classMode !== 'OFF'
        ? buildDbNonSecretPreFilter()
        : undefined;

    // P92 (MEM-EXPIRED-NOT-SERVED): exclude expired AiMemory rows, matching AiMemoryService.getAll and SemanticMemoryService.
    const aiMemoryWhere: any = {
      ...whereBase,
      category: { notIn: unreadCategories },
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      ...(classPreFilter ? { AND: [classPreFilter] } : {}),
    };
    const temporalWhere: any = classPreFilter
      ? { ...whereBase, AND: [classPreFilter] }
      : whereBase;
    const cognitionWhere: any =
      applyDbPreFilter && readerCtx?.reader
        ? { ...whereBase, userId: readerCtx.reader }
        : whereBase;
    const skipCognition = applyDbPreFilter && readerCtx?.reader === null;

    const includeEpisodic = options.includeEpisodic !== false;
    const episodicSince = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    // Some episodic memory is PERSONAL. AiExecutionLog and CortexActionLog carry
    // a userId and a rationale describing why someone asked for something; those
    // belong to the person, not the company. Business-wide stores are
    // deliberately NOT narrowed — an assistant that could not see that an invoice
    // went overdue because a colleague was the one who noticed would be useless.
    const episodicWhere: any = { businessId, createdAt: { gte: episodicSince } };

    // Only AiExecutionLog and CortexActionLog actually HAVE a userId column.
    // BusinessEvent does not — it identifies the actor via actorType/actorId.
    //
    // This was one object shared by all three. Adding `userId` to it made the
    // BusinessEvent query reference a column that does not exist, Prisma
    // rejected it, and because all eight stores are awaited by a single
    // Promise.all with one shared .catch() returning eight empty arrays, EVERY
    // store was lost — not just business events. The live chat always supplies a
    // userId, so the entire "WHAT YOU HAVE OBSERVED" section was silently absent
    // from every authenticated message, leaving one warn line behind.
    //
    // Worth knowing why it was easy to get wrong: apps/server/prisma/schema.prisma
    // is a stale duplicate whose BusinessEvent DOES declare userId. The runtime
    // schema is packages/db/prisma/schema.prisma, which is what PrismaService
    // binds to.
    // FU-KEY-EVENT-COLUMNS (D-220): the business's events, business-wide, but not KEY's own observations (its
    // decision, process and calibration logs, its cortex claims), which the KEY event writer keeps in business_events
    // for KEY's self-model: they are KEY's bookkeeping, not something that happened in the business, and would crowd
    // the business's events out of the 50 read.
    const episodicWhereOfEvents: any = { ...episodicWhere, NOT: { source: KEY_OBSERVATION_SOURCE } };
    const personalWhere: any = { ...episodicWhere };
    if (options.userId) personalWhere.userId = options.userId;
    if (applyDbPreFilter && readerCtx?.reader) personalWhere.userId = readerCtx.reader;
    // W11-FLOW-PERCEPTION-SCOPE review CR-W11FPS-1: a read that names the stores it wants (sourceTypes) does not
    // query a personal store it leaves out. A prompt with no reader names the business-wide stores, so it reads no
    // member's AiExecutionLog or CortexActionLog row at all, rather than every member's rows to drop afterwards.
    const readsPersonal = (source: MemorySourceType) =>
      includeEpisodic &&
      !(applyDbPreFilter && readerCtx?.reader === null) &&
      (!options.sourceTypes || options.sourceTypes.includes(source));

    const resolvedTemporalClass = new Map<string, ReadMemoryClassification>();

    const loadAiMemories = async () => {
      const fetchPage = (skip: number) =>
        this.prisma.client.aiMemory.findMany({
          where: aiMemoryWhere,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          ...(skip > 0 ? { skip } : {}),
          take: 50,
          select: {
            id: true,
            businessId: true,
            category: true,
            key: true,
            value: true,
            source: true,
            confidence: true,
            dataClass: true,
            moduleScope: true,
            createdAt: true,
          },
        });
      if (!applyDbPreFilter || !readerCtx) return fetchPage(0);
      return fetchProjectedBatch({
        targetCount: 50,
        batchSize: 50,
        fetchPage: (skip) => fetchPage(skip),
        projectPage: (page) =>
          page.filter((m: any) => {
            const classified = classifyAiMemoryForRead({
              id: m.id,
              category: m.category,
              key: m.key,
              value: m.value,
              source: m.source ?? null,
              dataClass: m.dataClass ?? null,
              moduleScope: m.moduleScope ?? null,
            });
            return evaluateMemoryClassAccess(
              {
                dataClass: classified.dataClass,
                moduleScope: classified.moduleScope,
                invalidDataClass: classified.invalidDataClass,
                invalidModuleScope: classified.invalidModuleScope,
                hasOwnerColumn: false,
                backstopTexts: [m.category, m.key, m.value],
                skipExpenseBackstop: m.category === DOCUMENT_EXTRACTION_CATEGORY,
              },
              readerCtx,
            ).allowed;
          }),
      });
    };

    const loadTemporalMemories = async () => {
      const fetchPage = (skip: number) =>
        this.prisma.client.temporalFlowMemory.findMany({
          where: temporalWhere,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          ...(skip > 0 ? { skip } : {}),
          take: 50,
          select: {
            id: true,
            businessId: true,
            entityType: true,
            entityId: true,
            type: true,
            content: true,
            sourceModule: true,
            sourceEventIds: true,
            confidence: true,
            dataClass: true,
            moduleScope: true,
            createdAt: true,
            metadata: true,
          },
        });
      if (!applyDbPreFilter || !readerCtx) return fetchPage(0);
      return fetchProjectedBatch({
        targetCount: 50,
        batchSize: 50,
        fetchPage: (skip) => fetchPage(skip),
        projectPage: async (page) => {
          const legacyIds = new Set<string>();
          for (const t of page as any[]) {
            if (!t.dataClass && t.entityType !== 'business' && t.sourceModule !== 'key_cortex') {
              for (const evId of t.sourceEventIds ?? []) legacyIds.add(evId);
            }
          }
          const pageEventMap = new Map<string, TemporalEventProvenance>();
          if (legacyIds.size > 0 && this.prisma.client.temporalFlowEvent?.findMany) {
            try {
              const fetched = await this.prisma.client.temporalFlowEvent.findMany({
                where: { businessId, id: { in: [...legacyIds] } },
                select: {
                  id: true,
                  source: true,
                  type: true,
                  module: true,
                  entityType: true,
                  title: true,
                  summary: true,
                  description: true,
                },
              });
              for (const ev of fetched) pageEventMap.set(ev.id, ev);
            } catch (err: unknown) {
              this.logger.warn(
                `[unifiedMemory][${businessId}] temporal event resolution failed (fail closed): ${err instanceof Error ? err.message : String(err)}`,
              );
            }
          }
          return page.filter((t: any) => {
            const classified = classifyTemporalMemoryForRead(
              {
                id: t.id,
                entityType: t.entityType,
                entityId: t.entityId ?? null,
                type: t.type ?? null,
                sourceModule: t.sourceModule ?? null,
                sourceEventIds: Array.isArray(t.sourceEventIds) ? t.sourceEventIds : [],
                metadata: t.metadata,
                content: t.content ?? null,
                dataClass: t.dataClass ?? null,
                moduleScope: t.moduleScope ?? null,
              },
              pageEventMap,
            );
            resolvedTemporalClass.set(t.id, classified);
            return evaluateMemoryClassAccess(
              {
                dataClass: classified.dataClass,
                moduleScope: classified.moduleScope,
                invalidDataClass: classified.invalidDataClass,
                invalidModuleScope: classified.invalidModuleScope,
                hasOwnerColumn: false,
                backstopTexts: [t.entityType, t.type, t.sourceModule, t.content],
                unclassifiedRequiresAllModules: true,
              },
              readerCtx,
            ).allowed;
          });
        },
      });
    };

    const [
      aiMemories,
      genomeEvents,
      temporalMemories,
      cognitionMemories,
      cognitiveEvents,
      businessEvents,
      aiExecutionLogs,
      cortexActionLogs,
    ] = await Promise.all([
      loadAiMemories(),
      this.prisma.client.genomeMemoryEvent.findMany({
        where: whereBase,
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          sourceType: true,
          sourceEntityId: true,
          eventType: true,
          // FU-KEY-MEMORY-MONEY-SIGHT (SEC-W1FPMS-3): the row's module columns, carried in the fragment (genomeRowOf).
          domain: true,
          section: true,
          title: true,
          summary: true,
          confidenceDelta: true,
          createdAt: true,
          metadata: true,
        },
      }),
      loadTemporalMemories(),
      skipCognition
        ? Promise.resolve([])
        : this.prisma.client.cognitionMemory.findMany({
            where: cognitionWhere,
            orderBy: { createdAt: 'desc' },
            take: 50,
            select: {
              id: true,
              userId: true,
              roleId: true,
              query: true,
              recommendation: true,
              userResponse: true,
              confidence: true,
              lessonsLearned: true,
              createdAt: true,
              metadata: true,
            },
          }),
      this.prisma.client.cognitiveEvent.findMany({
        where: whereBase,
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          sourceType: true,
          sourceId: true,
          eventType: true,
          payload: true,
          confidence: true,
          createdAt: true,
        },
      }),
      includeEpisodic
        ? this.prisma.client.businessEvent.findMany({
            where: episodicWhereOfEvents,
            orderBy: { createdAt: 'desc' },
            take: 50,
            select: {
              id: true,
              eventType: true,
              subjectType: true,
              subjectId: true,
              actorType: true,
              actorId: true,
              action: true,
              before: true,
              after: true,
              metadata: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
      readsPersonal('ai_execution_log')
        ? this.prisma.client.aiExecutionLog.findMany({
            where: personalWhere,
            orderBy: { createdAt: 'desc' },
            take: 50,
            select: {
              id: true,
              userId: true,
              action: true,
              toolName: true,
              module: true,
              success: true,
              rationale: true,
              inputSummary: true,
              outputSummary: true,
              errorMessage: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
      readsPersonal('cortex_action_log')
        ? this.prisma.client.cortexActionLog.findMany({
            where: personalWhere,
            orderBy: { createdAt: 'desc' },
            take: 50,
            select: {
              id: true,
              userId: true,
              actionType: true,
              status: true,
              description: true,
              result: true,
              error: true,
              requiresApproval: true,
              estimatedImpact: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
      // Settled individually, NOT Promise.all with one shared catch.
      //
      // A single shared .catch() returning eight empty arrays meant any one
      // malformed query silently erased all eight stores. That is precisely how
      // the BusinessEvent/userId bug above stayed invisible: perception looked
      // merely empty rather than broken. Now a bad store costs only itself, and
      // says which one it was.
    ].map((p, i) => {
      const names = [
        'aiMemory', 'genomeMemoryEvent', 'temporalFlowMemory', 'cognitionMemory',
        'cognitiveEvent', 'businessEvent', 'aiExecutionLog', 'cortexActionLog',
      ];
      return Promise.resolve(p)
        .then((res) => {
          channelDiagnostics?.push({
            channel: names[i],
            status: Array.isArray(res) && res.length > 0 ? 'OK' : 'NO_MATCH',
          });
          return res;
        })
        .catch((err: unknown) => {
          const errorMessage = err instanceof Error ? err.message : String(err);
          channelDiagnostics?.push({ channel: names[i], status: 'UNAVAILABLE' });
          degradedChannels?.push({ channel: names[i], error: errorMessage });
          this.logger.warn(`Structured memory load failed for ${names[i]}: ${errorMessage}`);
          return [] as any[];
        });
    }));

    const rows: RawMemoryRow[] = [];

    for (const m of aiMemories as any[]) {
      const classMeta: MemoryClassFragmentMeta = {
        store: 'ai_memory',
        dataClass: m.dataClass ?? null,
        moduleScope: m.moduleScope ?? null,
        hasOwnerColumn: false,
        category: m.category,
        key: m.key,
        source: m.source ?? null,
      };
      rows.push({
        id: m.id,
        businessId: m.businessId,
        sourceType: 'ai_memory',
        category: m.category,
        key: m.key,
        value: m.value,
        source: m.source ?? null,
        dataClass: m.dataClass ?? null,
        moduleScope: m.moduleScope ?? null,
        content: `${m.category}.${m.key}: ${m.value}`,
        confidence: m.confidence ?? 1,
        createdAt: m.createdAt,
        metadata: { [MEMORY_CLASS_METADATA_KEY]: classMeta },
      });
    }

    for (const e of genomeEvents as any[]) {
      rows.push({
        id: e.id,
        businessId: e.businessId,
        sourceType: 'genome_memory_event',
        sourceEntityId: e.sourceEntityId,
        eventType: e.eventType,
        title: e.title,
        summary: e.summary,
        content: e.summary ?? e.title,
        confidence: e.confidenceDelta ? 0.5 + e.confidenceDelta / 2 : 0.5,
        createdAt: e.createdAt,
        metadata: this.genomeMetadata(e),
      });
    }

    for (const t of temporalMemories as any[]) {
      const resolved = resolvedTemporalClass.get(t.id);
      const effectiveDataClass =
        resolved && !resolved.invalidDataClass && !t.dataClass ? resolved.dataClass : (t.dataClass ?? null);
      const effectiveModuleScope =
        resolved && !resolved.invalidModuleScope && !t.dataClass
          ? resolved.moduleScope
          : (t.moduleScope ?? null);
      const classMeta: MemoryClassFragmentMeta = {
        store: 'temporal_flow_memory',
        dataClass: effectiveDataClass,
        moduleScope: effectiveModuleScope,
        hasOwnerColumn: false,
        entityType: t.entityType,
        entityId: t.entityId ?? null,
        type: t.type ?? null,
        sourceModule: t.sourceModule ?? null,
        sourceEventIds: Array.isArray(t.sourceEventIds) ? t.sourceEventIds : [],
      };
      rows.push({
        id: t.id,
        businessId: t.businessId,
        sourceType: 'temporal_flow_memory',
        entityType: t.entityType,
        entityId: t.entityId,
        type: t.type,
        sourceModule: t.sourceModule ?? null,
        sourceEventIds: Array.isArray(t.sourceEventIds) ? t.sourceEventIds : [],
        dataClass: effectiveDataClass,
        moduleScope: effectiveModuleScope,
        content: t.content,
        confidence: t.confidence,
        createdAt: t.createdAt,
        metadata: this.withClassMetadata(t.metadata, classMeta),
      });
    }

    for (const c of cognitionMemories as any[]) {
      const lessons = Array.isArray(c.lessonsLearned) ? c.lessonsLearned.join(' ') : '';
      const classMeta: MemoryClassFragmentMeta = {
        store: 'cognition_memory',
        dataClass: 'PERSONAL',
        moduleScope: [],
        ownerUserId: c.userId ?? null,
        hasOwnerColumn: true,
      };
      rows.push({
        id: c.id,
        businessId: c.businessId,
        sourceType: 'cognition_memory',
        dataClass: 'PERSONAL',
        moduleScope: [],
        ownerUserId: c.userId ?? null,
        content: `Query: ${c.query}\nRecommendation: ${c.recommendation}\nUser response: ${c.userResponse}\nLessons: ${lessons}`,
        confidence: c.confidence,
        createdAt: c.createdAt,
        metadata: this.withClassMetadata(c.metadata, classMeta),
      });
    }

    for (const e of cognitiveEvents as any[]) {
      rows.push({
        id: e.id,
        businessId: e.businessId,
        sourceType: 'cognitive_event',
        sourceEntityId: e.sourceId,
        eventType: e.eventType,
        content: `${e.eventType}: ${JSON.stringify(e.payload)}`,
        confidence: e.confidence,
        createdAt: e.createdAt,
        // FU-KEY-MEMORY-MONEY-SIGHT (review COR-W1FPMS-1 follow-up): the payload itself, so a prompt's projection reads a
        // task's own type (and a proposal's action and status, SEC-W1FPMS-4) without parsing the rendered content.
        metadata: { sourceType: e.sourceType, payload: e.payload },
      });
    }

    for (const e of businessEvents as any[]) {
      rows.push({
        id: e.id,
        businessId: e.businessId,
        sourceType: 'business_event',
        entityType: e.subjectType,
        entityId: e.subjectId,
        eventType: e.eventType,
        content: `${e.actorType} ${e.action} ${e.subjectType}${e.after ? ': ' + JSON.stringify(e.after) : ''}`,
        confidence: 0.8,
        createdAt: e.createdAt,
        // FU-KEY-MEMORY-MONEY-SIGHT (SEC-W1FPMS-4): its actor type and action too, which a memberless turn's proposal
        // line is built from (the rendered content is never parsed back).
        metadata: { before: e.before, after: e.after, source: e.source, metadata: e.metadata, actorType: e.actorType, action: e.action },
      });
    }

    for (const l of aiExecutionLogs as any[]) {
      rows.push({
        id: l.id,
        businessId: l.businessId,
        sourceType: 'ai_execution_log',
        ownerUserId: l.userId ?? null,
        eventType: l.action,
        content: `${l.action}${l.toolName ? ' (' + l.toolName + ')' : ''}${l.module ? ' [' + l.module + ']' : ''}: ${l.success ? 'success' : 'failure'} — ${l.rationale ?? JSON.stringify(l.outputSummary ?? l.inputSummary ?? {})}`,
        confidence: l.success ? 0.85 : 0.6,
        createdAt: l.createdAt,
        metadata: { toolName: l.toolName, module: l.module, success: l.success, errorMessage: l.errorMessage } as Record<string, unknown>,
      });
    }

    for (const l of cortexActionLogs as any[]) {
      rows.push({
        id: l.id,
        businessId: l.businessId,
        sourceType: 'cortex_action_log',
        ownerUserId: l.userId ?? null,
        eventType: l.actionType,
        content: `${l.actionType}: ${l.status}${l.description ? ' — ' + l.description : ''}${l.result ? ' — ' + l.result : ''}`,
        confidence: l.status === 'success' ? 0.9 : 0.6,
        createdAt: l.createdAt,
        metadata: { status: l.status, requiresApproval: l.requiresApproval, estimatedImpact: l.estimatedImpact },
      });
    }

    return rows;
  }
  private async filterRowsBeforeRank(businessId: string, rows: RawMemoryRow[], readerCtx?: MemoryReaderContext): Promise<RawMemoryRow[]> {
    return this.filterDelegate.filterRowsBeforeRank(businessId, rows, readerCtx);
  }
  private withClassMetadata(metadata: unknown, classMeta: MemoryClassFragmentMeta): Record<string, unknown> {
    return this.filterDelegate.withClassMetadata(metadata, classMeta);
  }
  async retrieveEpisodicContext(businessId: string, options: Omit<MemoryRetrievalOptions, 'includeEpisodic'> = {}): Promise<MemoryFragment[]> {
    return this.pipelineDelegate.retrieveEpisodicContext(businessId, options);
  }
  private async loadSemanticMemory(businessId: string, query: string, options: MemoryRetrievalOptions, channelDiagnostics?: MemoryChannelDiagnostic[], degradedChannels?: MemoryChannelDegradation[]): Promise<RawMemoryRow[]> {
    return this.pipelineDelegate.loadSemanticMemory(businessId, query, options, channelDiagnostics, degradedChannels);
  }
  private sourceWeight(sourceType: MemorySourceType): number {
    return this.filterDelegate.sourceWeight(sourceType);
  }
  private extractTitle(row: RawMemoryRow): string {
    return this.filterDelegate.extractTitle(row);
  }
  private extractContent(row: RawMemoryRow): string {
    return this.filterDelegate.extractContent(row);
  }
  private genomeMetadata(e: {
    sourceType?: string | null;
    eventType?: string | null;
    domain?: string | null;
    section?: string | null;
    metadata?: unknown;
  }): Record<string, unknown> {
    return this.filterDelegate.genomeMetadata(e);
  }
  private semanticMetadata(r: {
    sourceType: string;
    sourceId: string;
    metadata?: unknown;
    dataClass?: string | null;
    moduleScope?: string[] | null;
  }): Record<string, unknown> {
    return this.filterDelegate.semanticMetadata(r);
  }
  private safeMetadata(metadata: any): Record<string, unknown> | undefined {
    return this.filterDelegate.safeMetadata(metadata);
  }
}
