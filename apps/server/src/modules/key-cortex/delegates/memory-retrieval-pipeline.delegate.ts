import type { MemoryChannelDiagnostic, MemoryChannelDegradation, MemoryFragment, MemoryRetrievalOptions, MemorySourceType } from '../unified-memory.types';
import { assertTenantScopedRows, fuseReciprocalRank, rankByBm25, type RankedSearchHit } from '@keyflow/shared';
import type { RawMemoryRow, UnifiedMemoryRetrievalHost } from './memory-retrieval-helpers';

export class MemoryRetrievalPipelineDelegate {
  constructor(private readonly host: UnifiedMemoryRetrievalHost) {}


  async retrieveContextCore(
    businessId: string,
    options: MemoryRetrievalOptions = {},
  ): Promise<{
    fragments: MemoryFragment[];
    channels: MemoryChannelDiagnostic[];
    degradedDetails: MemoryChannelDegradation[];
    rankingEngine: 'E07_HYBRID_RRF' | 'RECENCY_CONFIDENCE';
  }> {
    const limit = options.limit ?? 20;
    const now = Date.now();
    const halfLifeMs = this.host.RECENCY_HALF_LIFE_DAYS * 24 * 60 * 60 * 1000;
    const channelDiagnostics: MemoryChannelDiagnostic[] = [];
    const degradedChannels: MemoryChannelDegradation[] = [];

    const [structuredRows, semanticRows] = await Promise.all([
      this.host.loadStructuredMemory(businessId, options, channelDiagnostics, degradedChannels),
      options.query ? this.host.loadSemanticMemory(businessId, options.query, options, channelDiagnostics, degradedChannels) : [],
    ]);

    const combinedRows = [...structuredRows, ...semanticRows];
    // MEM-CLASS-READ (P137, design 6.1): filter BEFORE ranking and BEFORE any count/slice so a
    // withheld item changes nothing a reader sees (not rank, not score, not count, not top-K slot).
    const sightFilteredRows = await this.host.filterRowsBeforeRank(businessId, combinedRows, options.readerContext);

    // KeyAgentConfig.memoryScope enforcement (`business | user | session`) BEFORE ranking/slicing.
    const memoryScope = options.memoryScope ?? 'business';
    const allRows = this.host.filterRowsByMemoryScope(sightFilteredRows, memoryScope, options);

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
        text: `${this.host.extractTitle(row)} ${this.host.extractContent(row)}`,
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

    const decayCutoffMs = this.host.DECAY_CUTOFF_DAYS * 24 * 60 * 60 * 1000;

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

      const sourceWeight = this.host.sourceWeight(sourceType);
      let rankScore = useE07Hybrid
        ? relevanceScore * 0.65 + recencyScore * 0.2 + sourceWeight * 0.15
        : relevanceScore * 0.45 + recencyScore * 0.35 + sourceWeight * 0.2;

      if (options.entityId && (row.entityId ?? row.sourceEntityId) === options.entityId) {
        rankScore *= 1.2;
      }

      return {
        id: row.id,
        sourceType,
        title: this.host.extractTitle(row),
        content: this.host.extractContent(row),
        timestamp: new Date(row.createdAt),
        confidence: row.confidence ?? 0.5,
        relevanceScore,
        recencyScore,
        rankScore,
        entityId: row.entityId ?? row.sourceEntityId ?? null,
        entityType: row.entityType ?? null,
        metadata: this.host.safeMetadata(row.metadata),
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



  /**
   * Retrieve only episodic memory fragments (business events, AI execution logs,
   * cortex action logs) from the last 90 days.
   */
  async retrieveEpisodicContext(
    businessId: string,
    options: Omit<MemoryRetrievalOptions, 'includeEpisodic'> = {},
  ): Promise<MemoryFragment[]> {
    return this.host.retrieveContext(businessId, {
      ...options,
      includeEpisodic: true,
      sourceTypes: ['business_event', 'ai_execution_log', 'cortex_action_log'],
    });
  }



  async loadSemanticMemory(
    businessId: string,
    query: string,
    options: MemoryRetrievalOptions,
    channelDiagnostics?: MemoryChannelDiagnostic[],
    degradedChannels?: MemoryChannelDegradation[],
  ): Promise<RawMemoryRow[]> {
    // MEM-UNIFIED-SEMANTIC-SIGHT (D-257, D-234, D-100): a hit's text is whatever its source holds (a temporal summary of
    // an overdue invoice, a statement chunk, a money pattern's copy), so a read that carries no reader's sight reads no
    // semantic memory at all (fail closed).
    const sight = options.semanticSight;
    if (!sight) return [];
    try {
      const results = await this.host.semanticMemory.search({
        businessId,
        query,
        limit: options.limit ?? 20,
        sourceTypes: options.sourceTypes?.filter((s) =>
          ['ai_memory_embedding', 'memory', 'event', 'conversation', 'document'].includes(s as string),
        ) as any,
        minSimilarity: 0.65,
        // MEM-DOC-EXTRACTION-SIGHT (D-234): nor the copies of document extractions, unless the read asks for them and the
        // reader may see them.
        includeDocumentExtractionCopies: options.documentExtractions === true && sight.includeDocumentExtractionCopies === true,
        // MEM-UNIFIED-SEMANTIC-SIGHT: MEM-SEMANTIC-SIGHT's reader projection (readerSearchOptions): each hit resolved to its
        // source and kept only when its source's rule admits the reader, before the limit is cut.
        visibleTo: sight.visibleTo,
      });

      channelDiagnostics?.push({
        channel: 'semanticMemory',
        status: results.length > 0 ? 'OK' : 'NO_MATCH',
      });

      return results.map((r) => ({
        id: r.id,
        sourceType: 'ai_memory_embedding' as MemorySourceType,
        content: r.content,
        similarity: r.similarity,
        confidence: r.similarity,
        dataClass: r.dataClass ?? null,
        moduleScope: r.moduleScope ?? null,
        createdAt: r.metadata?.createdAt ? new Date(r.metadata.createdAt as string) : new Date(),
        // MEM-UNIFIED-SEMANTIC-SIGHT: the copy keeps its source, written after the copy's own metadata.
        metadata: this.host.semanticMetadata(r),
      }));
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      channelDiagnostics?.push({ channel: 'semanticMemory', status: 'UNAVAILABLE' });
      degradedChannels?.push({ channel: 'aiMemoryEmbedding', error: errorMessage });
      this.host.logger.warn(`Semantic memory search failed: ${errorMessage}`);
      return [];
    }
  }
}
