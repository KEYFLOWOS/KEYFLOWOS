import type { Logger } from '@nestjs/common';
import type { PrismaService } from '../../../core/prisma/prisma.service';
import type { SemanticMemoryService } from '../../ai/semantic-memory.service';
import type {
  MemoryChannelDiagnostic,
  MemoryChannelDegradation,
  MemoryFragment,
  MemoryReaderContext,
  MemoryRetrievalDiagnostics,
  MemoryRetrievalOptions,
  MemorySourceType,
  SemanticSource,
} from '../unified-memory.types';

export interface RawMemoryRow {
  id: string;
  businessId?: string;
  createdAt: Date;
  content?: string;
  summary?: string;
  title?: string;
  confidence?: number;
  entityId?: string | null;
  entityType?: string | null;
  sourceType?: string;
  sourceEntityId?: string | null;
  eventType?: string;
  type?: string;
  metadata?: any;
  similarity?: number;
  category?: string;
  key?: string;
  value?: string;
  source?: string | null;
  sourceModule?: string | null;
  sourceEventIds?: string[];
  dataClass?: string | null;
  moduleScope?: readonly string[] | null;
  ownerUserId?: string | null;
  userResponse?: string;
  recommendation?: string;
  lessonsLearned?: string[];
}

export interface UnifiedMemoryRetrievalHost {
  logger: Logger;
  RECENCY_HALF_LIFE_DAYS: number;
  DECAY_CUTOFF_DAYS: number;
  prisma: PrismaService;
  semanticMemory: SemanticMemoryService;
  resolveAgentMemoryScope(businessId: string): Promise<'business' | 'user' | 'session'>;
  retrieveContext(businessId: string, options?: MemoryRetrievalOptions): Promise<MemoryFragment[]>;
  retrieveContextCore(businessId: string, options: MemoryRetrievalOptions): Promise<{ fragments: MemoryFragment[]; degraded: boolean; diagnostics: MemoryRetrievalDiagnostics }>;
  filterRowsByMemoryScope(rows: RawMemoryRow[], scope: 'business' | 'user' | 'session', options: MemoryRetrievalOptions): RawMemoryRow[];
  loadStructuredMemory(businessId: string, options: MemoryRetrievalOptions, channelDiagnostics?: MemoryChannelDiagnostic[], degradedChannels?: MemoryChannelDegradation[]): Promise<RawMemoryRow[]>;
  filterRowsBeforeRank(businessId: string, rows: RawMemoryRow[], reader: MemoryReaderContext | undefined): Promise<RawMemoryRow[]>;
  withClassMetadata(metadata: Record<string, unknown> | undefined, row: RawMemoryRow): Record<string, unknown> | undefined;
  loadSemanticMemory(businessId: string, query: string, options: MemoryRetrievalOptions, channelDiagnostics?: MemoryChannelDiagnostic[], degradedChannels?: MemoryChannelDegradation[]): Promise<RawMemoryRow[]>;
  sourceWeight(sourceType: MemorySourceType): number;
  extractTitle(row: RawMemoryRow): string;
  extractContent(row: RawMemoryRow): string;
  genomeMetadata(row: RawMemoryRow): Record<string, unknown>;
  semanticMetadata(r: { sourceType: string; sourceId: string; metadata?: unknown }): Record<string, unknown>;
  safeMetadata(metadata: unknown): Record<string, unknown> | undefined;
}
