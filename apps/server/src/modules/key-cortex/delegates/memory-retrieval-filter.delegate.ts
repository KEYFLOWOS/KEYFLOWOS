import { logNonFatalError } from '../../../core/observability/non-fatal-error';
import { DOCUMENT_EXTRACTION_CATEGORY } from '../../ai/ai-memory.service';
import { GENOME_ROW_METADATA_KEY, MEMORY_CLASS_METADATA_KEY, SEMANTIC_SOURCE_METADATA_KEY } from '../unified-memory.types';
import type { GenomeRowColumns, MemoryClassFragmentMeta, MemoryReaderContext, MemoryRetrievalOptions, MemorySourceType, SemanticSource } from '../unified-memory.types';
import { classifyAiMemoryForRead, classifyEmbeddingForRead, classifyTemporalMemoryForRead, evaluateBusinessEventForReader, evaluateEpisodicLogForReader, evaluateMemoryClassAccess, getMemoryClassReadMode, isRowUnconditionallySecret, logMemoryClassShadowDiff, type MemoryClassShadowDiffEntry } from '../memory-class-read-projection';
import type { TemporalEventProvenance } from '../../ai/memory-classification';
import { isMoneyLabel, isMoneyMemoryEvent } from '../../business-genome/key-genome/genome-finance-scope';
import type { RawMemoryRow, UnifiedMemoryRetrievalHost } from './memory-retrieval-helpers';

export class MemoryRetrievalFilterDelegate {
  constructor(private readonly host: UnifiedMemoryRetrievalHost) {}


  filterRowsByMemoryScope(
    rows: RawMemoryRow[],
    scope: 'business' | 'user' | 'session',
    options: MemoryRetrievalOptions,
  ): RawMemoryRow[] {
    if (scope === 'business') return rows;
    if (scope === 'user') {
      const actorId = options.userId ?? options.readerContext?.reader ?? null;
      if (!actorId) return [];
      return rows.filter((row) => {
        if (row.ownerUserId && row.ownerUserId === actorId) return true;
        const meta = row.metadata && typeof row.metadata === 'object' ? (row.metadata as Record<string, unknown>) : null;
        return typeof meta?.userId === 'string' && meta.userId === actorId;
      });
    }
    // scope === 'session'
    const sessionId = options.sessionId;
    if (!sessionId) return [];
    return rows.filter((row) => {
      const meta = row.metadata && typeof row.metadata === 'object' ? (row.metadata as Record<string, unknown>) : null;
      return typeof meta?.sessionId === 'string' && meta.sessionId === sessionId;
    });
  }



  /**
   * MEM-CLASS-READ (P137, design 6.1): filters candidate rows across ALL stores
   * through the unified `data_class` / `module_scope` / `PERSONAL` / backstop
   * projection BEFORE composite ranking and BEFORE slicing to `limit`.
   */
  async filterRowsBeforeRank(
    businessId: string,
    rows: RawMemoryRow[],
    readerCtx?: MemoryReaderContext,
  ): Promise<RawMemoryRow[]> {
    const mode = getMemoryClassReadMode();
    if (mode === 'OFF') return rows;

    // Even when no readerContext is passed, SECRET_BEARING and secret-pattern rows are NEVER served.
    if (!readerCtx) {
      if (mode === 'SHADOW') return rows;
      return rows.filter(
        (r) =>
          !isRowUnconditionallySecret(r.dataClass, [
            r.value,
            r.content,
            r.summary,
            r.title,
            r.recommendation,
          ]),
      );
    }

    // Batch-resolve source temporal events for any remaining legacy dataClass=null TemporalFlowMemory rows.
    const legacyEventIds = new Set<string>();
    for (const row of rows) {
      if (
        row.sourceType === 'temporal_flow_memory' &&
        !row.dataClass &&
        row.entityType !== 'business' &&
        row.sourceModule !== 'key_cortex'
      ) {
        for (const evId of row.sourceEventIds ?? []) legacyEventIds.add(evId);
      }
    }
    const eventMap = new Map<string, TemporalEventProvenance>();
    if (legacyEventIds.size > 0 && this.host.prisma.client.temporalFlowEvent?.findMany) {
      try {
        const fetched = await this.host.prisma.client.temporalFlowEvent.findMany({
          where: { businessId, id: { in: [...legacyEventIds] } },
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
        for (const ev of fetched) eventMap.set(ev.id, ev);
      } catch (err: unknown) {
        this.host.logger.warn(
          `[unifiedMemory][${businessId}] temporal event resolution failed (fail closed): ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const PROPOSAL_GENOME_SOURCES = new Set(['KEY_ACTION_PROPOSAL', 'GOVERNANCE_DECISION']);
    const isProposalEvent = (row: RawMemoryRow): boolean => {
      if (row.entityType === 'key_action_proposal') return true;
      if (row.eventType === 'GOVERNANCE_DECISION') return true;
      const ev = (row.eventType ?? '').toLowerCase();
      if (ev.includes('proposal')) return true;
      const meta = row.metadata && typeof row.metadata === 'object' ? (row.metadata as Record<string, unknown>) : null;
      if (meta) {
        if (typeof meta.sourceType === 'string' && meta.sourceType.toLowerCase().includes('proposal')) {
          return true;
        }
        const genomeRow =
          meta[GENOME_ROW_METADATA_KEY] && typeof meta[GENOME_ROW_METADATA_KEY] === 'object'
            ? (meta[GENOME_ROW_METADATA_KEY] as GenomeRowColumns)
            : null;
        if (typeof genomeRow?.sourceType === 'string' && PROPOSAL_GENOME_SOURCES.has(genomeRow.sourceType)) {
          return true;
        }
        const payload =
          meta.payload && typeof meta.payload === 'object' ? (meta.payload as Record<string, unknown>) : null;
        if (payload?.eventType === 'GOVERNANCE_DECISION' || payload?.subjectType === 'key_action_proposal') {
          return true;
        }
      }
      return false;
    };

    const evaluateRow = (row: RawMemoryRow) => {
      switch (row.sourceType) {
        case 'ai_memory': {
          const classified = classifyAiMemoryForRead({
            id: row.id,
            category: row.category ?? '',
            key: row.key ?? '',
            value: row.value ?? row.content ?? null,
            source: row.source ?? null,
            dataClass: row.dataClass ?? null,
            moduleScope: (row.moduleScope as readonly string[] | null | undefined) ?? null,
          });
          return evaluateMemoryClassAccess(
            {
              dataClass: classified.dataClass,
              moduleScope: classified.moduleScope,
              invalidDataClass: classified.invalidDataClass,
              invalidModuleScope: classified.invalidModuleScope,
              hasOwnerColumn: false,
              backstopTexts: [row.category, row.key, row.value ?? row.content],
              skipExpenseBackstop: row.category === DOCUMENT_EXTRACTION_CATEGORY,
            },
            readerCtx,
          );
        }
        case 'temporal_flow_memory': {
          const classified = classifyTemporalMemoryForRead(
            {
              id: row.id,
              entityType: row.entityType ?? 'business',
              entityId: row.entityId ?? null,
              type: row.type ?? null,
              sourceModule: row.sourceModule ?? null,
              sourceEventIds: row.sourceEventIds ?? [],
              metadata: row.metadata,
              content: row.content ?? null,
              dataClass: row.dataClass ?? null,
              moduleScope: (row.moduleScope as readonly string[] | null | undefined) ?? null,
            },
            eventMap,
          );
          // R1 Blocker 3: stamp resolved classification onto fragment metadata so downstream
          // `readersOwnPromptMemory` does not re-classify legacy NULL rows without `eventMap`.
          if (!row.dataClass && !classified.invalidDataClass && !classified.invalidModuleScope) {
            const existingMeta =
              row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
                ? (row.metadata as Record<string, unknown>)
                : {};
            const existingClassMeta =
              existingMeta[MEMORY_CLASS_METADATA_KEY] &&
              typeof existingMeta[MEMORY_CLASS_METADATA_KEY] === 'object' &&
              !Array.isArray(existingMeta[MEMORY_CLASS_METADATA_KEY])
                ? (existingMeta[MEMORY_CLASS_METADATA_KEY] as Record<string, unknown>)
                : {};
            row.metadata = {
              ...existingMeta,
              [MEMORY_CLASS_METADATA_KEY]: {
                ...existingClassMeta,
                store: 'temporal_flow_memory',
                dataClass: classified.dataClass,
                moduleScope: classified.moduleScope,
              },
            };
          }
          return evaluateMemoryClassAccess(
            {
              dataClass: classified.dataClass,
              moduleScope: classified.moduleScope,
              invalidDataClass: classified.invalidDataClass,
              invalidModuleScope: classified.invalidModuleScope,
              hasOwnerColumn: false,
              backstopTexts: [row.entityType, row.type, row.sourceModule, row.content],
              unclassifiedRequiresAllModules: true,
            },
            readerCtx,
          );
        }
        case 'cognition_memory': {
          return evaluateMemoryClassAccess(
            {
              dataClass: 'PERSONAL',
              moduleScope: [],
              hasOwnerColumn: true,
              ownerUserId: row.ownerUserId ?? null,
              backstopTexts: [row.content],
            },
            readerCtx,
          );
        }
        case 'ai_memory_embedding': {
          const meta =
            row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
              ? (row.metadata as Record<string, unknown>)
              : {};
          const semanticSource =
            meta[SEMANTIC_SOURCE_METADATA_KEY] && typeof meta[SEMANTIC_SOURCE_METADATA_KEY] === 'object'
              ? (meta[SEMANTIC_SOURCE_METADATA_KEY] as { sourceType?: unknown })
              : undefined;
          const embSourceType =
            typeof semanticSource?.sourceType === 'string' ? semanticSource.sourceType : 'unknown';
          const classified = classifyEmbeddingForRead({
            id: row.id,
            sourceType: embSourceType,
            content: row.content ?? null,
            metadata: meta,
            dataClass: row.dataClass ?? null,
            moduleScope: (row.moduleScope as readonly string[] | null | undefined) ?? null,
          });
          const isDocExtraction =
            embSourceType === 'memory' &&
            (meta.category === DOCUMENT_EXTRACTION_CATEGORY || meta.type === DOCUMENT_EXTRACTION_CATEGORY);
          return evaluateMemoryClassAccess(
            {
              dataClass: classified.dataClass,
              moduleScope: classified.moduleScope,
              invalidDataClass: classified.invalidDataClass,
              invalidModuleScope: classified.invalidModuleScope,
              hasOwnerColumn: false,
              backstopTexts: [row.content],
              skipExpenseBackstop: isDocExtraction,
            },
            readerCtx,
          );
        }
        case 'ai_execution_log':
        case 'cortex_action_log': {
          const meta =
            row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
              ? (row.metadata as Record<string, unknown>)
              : {};
          return evaluateEpisodicLogForReader(
            {
              id: row.id,
              userId: row.ownerUserId ?? null,
              module: typeof meta.module === 'string' ? meta.module : null,
              toolName: typeof meta.toolName === 'string' ? meta.toolName : null,
              action: row.eventType ?? null,
              actionType: row.eventType ?? null,
              description: row.content ?? null,
            },
            readerCtx,
          );
        }
        case 'genome_memory_event': {
          // Proposal outcome genome records follow D-226/D-238 (memberlessProposalView / financialProposalRecordIds)
          if (isProposalEvent(row)) {
            if (isRowUnconditionallySecret(row.dataClass, [row.title, row.summary, row.content])) {
              return evaluateMemoryClassAccess(
                { dataClass: 'SECRET_BEARING', moduleScope: [] },
                readerCtx,
              );
            }
            return {
              allowed: true,
              reason: 'proposal_surface_projection',
              effectiveDataClass: 'GENERAL' as const,
              effectiveModuleScope: [],
            };
          }
          const meta =
            row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
              ? (row.metadata as Record<string, unknown>)
              : {};
          const genomeRow =
            meta[GENOME_ROW_METADATA_KEY] && typeof meta[GENOME_ROW_METADATA_KEY] === 'object'
              ? (meta[GENOME_ROW_METADATA_KEY] as GenomeRowColumns)
              : null;
          // Match FU-KEY-MEMORY-MONEY-SIGHT (`genomeModulesOf`): money genome events require `revenue:read`;
          // non-money genome summaries (e.g. OPERATIONS_GENOME) remain general business summaries.
          const isMoney = genomeRow
            ? isMoneyMemoryEvent(genomeRow) ||
              isMoneyLabel(genomeRow.domain) ||
              isMoneyLabel(genomeRow.section)
            : false;
          return evaluateMemoryClassAccess(
            {
              dataClass: isMoney ? 'REVENUE' : 'GENERAL',
              moduleScope: isMoney ? ['revenue'] : [],
              hasOwnerColumn: false,
              backstopTexts: [row.title, row.summary, row.content],
            },
            readerCtx,
          );
        }
        case 'business_event':
        case 'cognitive_event': {
          // Proposal events follow D-226 / D-238 (DB-backed financial classification + memberlessProposalView
          // in readersOwnPromptMemory); still enforce unconditional secret defense here.
          if (isProposalEvent(row)) {
            if (isRowUnconditionallySecret(row.dataClass, [row.content])) {
              return evaluateMemoryClassAccess(
                { dataClass: 'SECRET_BEARING', moduleScope: [] },
                readerCtx,
              );
            }
            return {
              allowed: true,
              reason: 'proposal_surface_projection',
              effectiveDataClass: 'GENERAL' as const,
              effectiveModuleScope: [],
            };
          }
          const meta =
            row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
              ? (row.metadata as Record<string, unknown>)
              : {};
          return evaluateBusinessEventForReader(
            {
              id: row.id,
              eventType: row.eventType ?? null,
              subjectType: row.entityType ?? (typeof meta.sourceType === 'string' ? meta.sourceType : null),
              action: typeof meta.action === 'string' ? meta.action : null,
              source: typeof meta.source === 'string' ? meta.source : null,
              before: meta.before,
              after: meta.after ?? meta.payload,
              metadata: meta.metadata,
            },
            readerCtx,
          );
        }
        default: {
          if (isRowUnconditionallySecret(row.dataClass, [row.content, row.value, row.summary])) {
            return evaluateMemoryClassAccess(
              { dataClass: 'SECRET_BEARING', moduleScope: [] },
              readerCtx,
            );
          }
          return {
            allowed: true,
            reason: 'deferred_to_surface_projection',
            effectiveDataClass: 'GENERAL' as const,
            effectiveModuleScope: [],
          };
        }
      }
    };

    if (mode === 'SHADOW') {
      try {
        const diffs: MemoryClassShadowDiffEntry[] = [];
        let projectedCount = 0;
        for (const row of rows) {
          const decision = evaluateRow(row);
          if (decision.allowed) projectedCount += 1;
          else {
            diffs.push({
              id: row.id ?? 'unknown',
              store: row.sourceType ?? 'unknown',
              dataClass: decision.effectiveDataClass,
              moduleScope: decision.effectiveModuleScope,
              legacyAllowed: true,
              projectedAllowed: false,
              reason: decision.reason,
            });
          }
        }
        logMemoryClassShadowDiff(this.host.logger, {
          path: 'UnifiedMemoryRetrievalService.retrieveContext',
          businessId,
          readerPresent: readerCtx.reader !== null,
          totalCandidates: rows.length,
          legacyCount: rows.length,
          projectedCount,
          diffs,
        });
      } catch (__nfErr) { logNonFatalError('unified-memory-retrieval.service', __nfErr);
        // Crash-isolated: shadow failure never impacts live retrieval.
      }
      return rows;
    }

    return rows.filter((row) => evaluateRow(row).allowed);
  }



  withClassMetadata(
    metadata: unknown,
    classMeta: MemoryClassFragmentMeta,
  ): Record<string, unknown> {
    const own = this.host.safeMetadata(metadata);
    const base = own && !Array.isArray(own) ? own : own === undefined ? {} : { raw: own };
    return { ...base, [MEMORY_CLASS_METADATA_KEY]: classMeta };
  }



  sourceWeight(sourceType: MemorySourceType): number {
    switch (sourceType) {
      case 'ai_memory':
        return 0.85;
      case 'ai_memory_embedding':
        return 0.8;
      case 'genome_memory_event':
        return 0.9;
      case 'temporal_flow_memory':
        return 0.75;
      case 'cognition_memory':
        return 0.8;
      case 'cognitive_event':
        return 0.75;
      case 'conversation':
        return 0.7;
      case 'business_event':
        return 0.8;
      case 'ai_execution_log':
        return 0.75;
      case 'cortex_action_log':
        return 0.85;
      default:
        return 0.5;
    }
  }



  extractTitle(row: RawMemoryRow): string {
    return row.title ?? row.eventType ?? row.type ?? row.category ?? row.key ?? 'Memory fragment';
  }



  extractContent(row: RawMemoryRow): string {
    return row.content ?? row.summary ?? row.value ?? row.recommendation ?? '';
  }



  /**
   * FU-KEY-MEMORY-MONEY-SIGHT (review SEC-W1FPMS-3; D-128, D-100): a genome fragment's metadata, the row's own metadata
   * with the row's sourceType, eventType, domain and section under GENOME_ROW_METADATA_KEY, written last so a writer's
   * metadata cannot stand in for them. The genome's REST routes withhold its money memory events (isMoneyMemoryEvent:
   * FINANCE_GENOME, a finance signal, CROSS_DOMAIN, the customer-sales snapshot) from a reader without revenue read;
   * the fragment carried none of these columns, so a KEY prompt could not apply the same rule.
   */
  genomeMetadata(e: {
    sourceType?: string | null;
    eventType?: string | null;
    domain?: string | null;
    section?: string | null;
    metadata?: unknown;
  }): Record<string, unknown> {
    const own = this.host.safeMetadata(e.metadata);
    const row: GenomeRowColumns = {
      sourceType: e.sourceType ?? null,
      eventType: e.eventType ?? null,
      domain: e.domain ?? null,
      section: e.section ?? null,
    };
    const base = own && !Array.isArray(own) ? own : own === undefined ? {} : { raw: own };
    return { ...base, [GENOME_ROW_METADATA_KEY]: row };
  }



  /**
   * MEM-UNIFIED-SEMANTIC-SIGHT (D-257): a semantic fragment's metadata: the copy's own, then its source (sourceType,
   * sourceId) under SEMANTIC_SOURCE_METADATA_KEY, written last so the copy's own metadata cannot stand in for it.
   */
  semanticMetadata(r: {
    sourceType: string;
    sourceId: string;
    metadata?: unknown;
    dataClass?: string | null;
    moduleScope?: string[] | null;
  }): Record<string, unknown> {
    const own = this.host.safeMetadata(r.metadata);
    const base = own && !Array.isArray(own) ? own : own === undefined ? {} : { raw: own };
    const source: SemanticSource = { sourceType: r.sourceType, sourceId: r.sourceId };
    const classMeta: MemoryClassFragmentMeta = {
      store: 'ai_memory_embedding',
      dataClass: r.dataClass ?? null,
      moduleScope: r.moduleScope ?? null,
      hasOwnerColumn: false,
      source: r.sourceType,
    };
    return {
      ...base,
      [SEMANTIC_SOURCE_METADATA_KEY]: source,
      [MEMORY_CLASS_METADATA_KEY]: classMeta,
    };
  }



  safeMetadata(metadata: any): Record<string, unknown> | undefined {
    if (!metadata) return undefined;
    if (typeof metadata === 'object') return metadata as Record<string, unknown>;
    try {
      return JSON.parse(metadata) as Record<string, unknown>;
    } catch (__nfErr) { logNonFatalError('unified-memory-retrieval.service', __nfErr);
      return { raw: metadata };
    }
  }
}
