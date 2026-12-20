import type { MemoryChannelDiagnostic, MemoryChannelDegradation, MemoryFragment, MemoryRetrievalOptions, MemorySourceType } from '../unified-memory.types';
import type { RawMemoryRow, UnifiedMemoryRetrievalHost } from './memory-retrieval-helpers';

export class MemoryRetrievalPipelineDelegate {
  constructor(private readonly host: UnifiedMemoryRetrievalHost) {}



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
