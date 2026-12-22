import { MEMORY_STORE_PATHS_PART1 } from './memory-path-registry-part1';
import { MEMORY_STORE_PATHS_PART2 } from './memory-path-registry-part2';
/**
 * MEM-CENSUS (P107; D-100, D-128, D-227, D-234, D-238, D-254, D-257)
 *
 * Canonical machine-readable registry of every KEY memory read and write path
 * across `apps/server/src`, enforced by `memory-path-census.spec.ts`.
 *
 * Scope (10 Prisma models / SQL tables):
 *   - AiMemory (`aiMemory` / `ai_memories`)
 *   - AiMemoryEmbedding (`aiMemoryEmbedding` / `ai_memory_embeddings`)
 *   - TemporalFlowMemory (`temporalFlowMemory` / `temporal_flow_memories`)
 *   - CognitionMemory (`cognitionMemory` / `cognition_memories`)
 *   - KeyCortexMemory (`keyCortexMemory` / `key_cortex_memories`)
 *   - GenomeMemoryEvent (`genomeMemoryEvent` / `genome_memory_events`)
 *   - CognitiveEvent (`cognitiveEvent` / `cognitive_events`)
 *   - BusinessEvent (`businessEvent` / `business_events`)
 *   - AiExecutionLog (`aiExecutionLog` / `ai_execution_logs`)
 *   - CortexActionLog (`cortexActionLog` / `cortex_action_logs`)
 *
 * Genome read paths are inventoried and projected by FU-KEY-GENOME-READS-RESIDUAL
 * (`genome-context-for-reader.ts`, `genome-read-projections.ts`, and
 * `__tests__/genome-reads-residual*.spec.ts`); this registry covers the 10
 * memory/event/log stores above and references those genome rows where relevant.
 */

export const MEMORY_STORE_MODELS = [
  'AiMemory',
  'AiMemoryEmbedding',
  'TemporalFlowMemory',
  'CognitionMemory',
  'KeyCortexMemory',
  'GenomeMemoryEvent',
  'CognitiveEvent',
  'BusinessEvent',
  'AiExecutionLog',
  'CortexActionLog',
] as const;

export type MemoryStoreModel = (typeof MEMORY_STORE_MODELS)[number];

export const MEMORY_ACCESS_KINDS = ['read', 'write'] as const;
export type MemoryAccessKind = (typeof MEMORY_ACCESS_KINDS)[number];

export const MEMORY_ACCESS_VIAS = ['prisma', 'raw-sql'] as const;
export type MemoryAccessVia = (typeof MEMORY_ACCESS_VIAS)[number];

export const TENANT_PREDICATE_STATUSES = [
  'yes',
  'no',
  'ambient-only',
  'platform',
] as const;
export type TenantPredicateStatus = (typeof TENANT_PREDICATE_STATUSES)[number];

export const MEMORY_SURFACES = [
  'prompt',
  'api',
  'stream',
  'cache',
  'internal',
  'writer',
] as const;
export type MemorySurface = (typeof MEMORY_SURFACES)[number];

export const MEMORY_PROJECTIONS = [
  'memory-class-read',
  'readersOwnPromptMemory',
  'semantic-memory-sight',
  'readersModuleSight',
  'temporal-sight',
  'salience-sight',
  'genome-sight',
  'writer-only',
  'system-internal',
  'unprojected',
  'dormant',
] as const;
export type MemoryProjection = (typeof MEMORY_PROJECTIONS)[number];

/**
 * Planned data classes per D-254 / D-257 (`MEM-CLASS-COLUMNS` / `MEM-CLASS-READ`).
 * `MIXED` denotes a general-purpose store or reader that currently carries rows
 * of multiple classes prior to `MEM-CLASS-COLUMNS` stamping per-row provenance.
 */
export const MEMORY_DATA_CLASSES = [
  'GENERAL',
  'REVENUE',
  'PERSONAL',
  'SECRET_BEARING',
  'UNCLASSIFIED',
  'MIXED',
] as const;
export type MemoryDataClass = (typeof MEMORY_DATA_CLASSES)[number];

export interface MemoryStorePathEntry {
  /** POSIX path relative to `apps/server/src`. */
  file: string;
  /** Enclosing symbol (`ClassName.methodName`, top-level function name, or `<module>`). */
  symbol: string;
  /** One of the 10 models in scope. */
  model: MemoryStoreModel;
  /** Prisma delegate op or raw SQL op (`$queryRaw`, `$queryRawUnsafe`, `$executeRaw`, `$executeRawUnsafe`). */
  op: string;
  /** Zero-based occurrence index when `(file, symbol, model, op)` appears multiple times in one symbol. */
  occurrenceIndex?: number;
  /** Direction of database access. */
  kind: MemoryAccessKind;
  /** Prisma delegate vs raw SQL. */
  via: MemoryAccessVia;
  /** Whether the DB query itself carries a tenant predicate (`businessId` / `business_id`). */
  tenantPredicate: TenantPredicateStatus;
  /** Surface reached by this access. */
  surface: MemorySurface;
  /** Reader projection applied (closed enum). */
  projection: MemoryProjection;
  /** Planned D-254/D-257 data class carried by rows on this path. */
  dataClass: MemoryDataClass;
  /** Owning packet(s) for gaps, unprojected paths, or dormant paths. */
  followUp?: string;
  /** Concise factual audit note. */
  notes?: string;
}

export interface MemoryServiceWriterEntry {
  /** POSIX path relative to `apps/server/src`. */
  file: string;
  /** Service class name (verified by AST to exist in `file`). */
  className: string;
  /** Service write door methods (each verified by AST to exist on `className`). */
  methods: readonly string[];
  /** Memory store models written through this service door. */
  stores: readonly MemoryStoreModel[];
  /** Planned D-254/D-257 data classes emitted by this writer. */
  dataClasses: readonly MemoryDataClass[];
  /** Downstream packet owning classification / writer updates. */
  followUp: string;
  /** Summary of what this writer persists and its provenance source. */
  notes: string;
}

export interface DormantMemoryPathEntry {
  /** POSIX path relative to `apps/server/src`. */
  file: string;
  /** Class name (verified by AST to exist in `file`). */
  className: string;
  /** Method name on `className` (verified by AST to exist and have 0 live non-test callers). */
  methodName: string;
  /** Why this path is dormant and guarded against gaining a live caller. */
  reason: string;
  /** Owning packet or ruling. */
  followUp: string;
}

export const MEMORY_STORE_PATHS: readonly MemoryStorePathEntry[] = [
  ...MEMORY_STORE_PATHS_PART1,
  {
    file: 'modules/ai/model-gateway.service.ts',
    symbol: 'ModelGatewayService.getPreferences',
    model: 'AiMemory',
    op: 'findUnique',
    kind: 'read',
    via: 'prisma',
    tenantPredicate: 'yes',
    surface: 'internal',
    projection: 'system-internal',
    dataClass: 'SECRET_BEARING',
    notes: 'Reads/writes AI provider preferences (including encrypted BYOK keys) and routing config in AiMemory settings rows.',
  },
  {
    file: 'modules/ai/model-gateway.service.ts',
    symbol: 'ModelGatewayService.loadRoutingConfig',
    model: 'AiMemory',
    op: 'findUnique',
    kind: 'read',
    via: 'prisma',
    tenantPredicate: 'yes',
    surface: 'internal',
    projection: 'system-internal',
    dataClass: 'GENERAL',
    notes: 'Reads/writes AI provider preferences (including encrypted BYOK keys) and routing config in AiMemory settings rows.',
  },
  {
    file: 'modules/ai/model-gateway.service.ts',
    symbol: 'ModelGatewayService.updatePreferences',
    model: 'AiMemory',
    op: 'upsert',
    kind: 'write',
    via: 'prisma',
    tenantPredicate: 'yes',
    surface: 'writer',
    projection: 'writer-only',
    dataClass: 'SECRET_BEARING',
    notes: 'Reads/writes AI provider preferences (including encrypted BYOK keys) and routing config in AiMemory settings rows.',
  },
  {
    file: 'modules/ai/model-gateway.service.ts',
    symbol: 'ModelGatewayService.updateRoutingConfig',
    model: 'AiMemory',
    op: 'upsert',
    kind: 'write',
    via: 'prisma',
    tenantPredicate: 'yes',
    surface: 'writer',
    projection: 'writer-only',
    dataClass: 'GENERAL',
    notes: 'Reads/writes AI provider preferences (including encrypted BYOK keys) and routing config in AiMemory settings rows.',
  },

  ...MEMORY_STORE_PATHS_PART2,
];

export const MEMORY_SERVICE_WRITERS: readonly MemoryServiceWriterEntry[] = [
  {
    file: 'modules/key-cortex/unified-memory-writer.service.ts',
    className: 'UnifiedMemoryWriterService',
    methods: ['store', 'storeBusinessFact', 'storeLesson', 'storeDocumentExtraction', 'remove'],
    stores: ['AiMemory', 'AiMemoryEmbedding'],
    dataClasses: ['GENERAL', 'REVENUE', 'MIXED'],
    followUp: 'MEM-CLASS-COLUMNS',
    notes: 'Primary KEY cortex write facade delegating to AiMemoryService.upsert/remove and optional SemanticMemoryService.store (storePreference is guarded DORMANT).',
  },
  {
    file: 'modules/ai/ai-memory.service.ts',
    className: 'AiMemoryService',
    methods: ['upsert', 'upsertMany', 'remove', 'removeCategory', 'recordApprovalSignal', 'summarizePatterns'],
    stores: ['AiMemory', 'AiMemoryEmbedding'],
    dataClasses: ['GENERAL', 'REVENUE', 'MIXED'],
    followUp: 'MEM-CLASS-COLUMNS',
    notes: 'Core AiMemory service routing writes through upsertAiMemoryDroppingStaleCopies and deletions through deleteAiMemoriesWithCopies.',
  },
  {
    file: 'modules/ai/semantic-memory.service.ts',
    className: 'SemanticMemoryService',
    methods: ['store', 'deleteBySource', 'recopyRewrittenRow', 'backfillFromAiMemory'],
    stores: ['AiMemoryEmbedding'],
    dataClasses: ['MIXED'],
    followUp: 'MEM-CLASS-COLUMNS',
    notes: 'Vector embedding store writing pgvector rows into ai_memory_embeddings with FOR SHARE liveness checks against ai_memories and deleteBySource dedup.',
  },
  {
    file: 'modules/temporal-flow/temporal-flow-memory.service.ts',
    className: 'TemporalFlowMemoryService',
    methods: ['createMemory', 'updateMemory', 'deleteMemory', 'summarizeThread', 'summarizeContact', 'summarizeChannel', 'compactBusiness'],
    stores: ['TemporalFlowMemory', 'AiMemoryEmbedding'],
    dataClasses: ['MIXED'],
    followUp: 'MEM-CLASS-COLUMNS, MEM-TEMPORAL-EMBED-DEDUP',
    notes: 'Writes temporal summaries into temporal_flow_memories and mirrors semantic copies into ai_memory_embeddings.',
  },
  {
    file: 'modules/key-cortex/adapters/temporal-adapter.service.ts',
    className: 'TemporalAdapterService',
    methods: ['storeMemory', 'updateMemory', 'deleteMemory', 'tagMemory', 'consolidateMemories'],
    stores: ['TemporalFlowMemory', 'AiMemoryEmbedding'],
    dataClasses: ['MIXED'],
    followUp: 'MEM-CLASS-COLUMNS',
    notes: 'KEY cortex tool adapter routing store_memory/update/delete/tag/consolidate into TemporalFlowMemoryService and TemporalFlowService.',
  },
  {
    file: 'modules/key-cortex/key-cortex-cerebellum.service.ts',
    className: 'KeyCortexCerebellumService',
    methods: ['consolidate'],
    stores: ['AiMemory', 'AiMemoryEmbedding'],
    dataClasses: ['GENERAL', 'MIXED'],
    followUp: 'MEM-CLASS-COLUMNS',
    notes: 'Consolidates recurring AiExecutionLog lessons into AiMemory via UnifiedMemoryWriterService.storeLesson.',
  },
  {
    file: 'modules/key-cortex/memory-consolidation.service.ts',
    className: 'MemoryConsolidationService',
    methods: ['run', 'withdrawMemberPromotions'],
    stores: ['AiMemory', 'AiMemoryEmbedding', 'CognitionMemory'],
    dataClasses: ['GENERAL', 'PERSONAL', 'MIXED'],
    followUp: 'MEM-CLASS-COLUMNS, MEM-CONSOLIDATION-CHECKPOINT',
    notes: 'Nightly memory consolidation (no age decay since P439, D-346): promoting memberless high-confidence facts to AiMemory, and withdrawing leaked member promotions.',
  },
  {
    file: 'modules/key-cortex/key-cortex-document.service.ts',
    className: 'KeyCortexDocumentService',
    methods: ['uploadDocument', 'extractData'],
    stores: ['AiMemory', 'AiMemoryEmbedding'],
    dataClasses: ['REVENUE', 'MIXED'],
    followUp: 'MEM-CLASS-COLUMNS',
    notes: 'Persists document extractions through UnifiedMemoryWriterService.storeDocumentExtraction (revenue-gated by MEM-DOC-EXTRACTION-SIGHT).',
  },
  {
    file: 'modules/key-cortex/key-cortex-event-bus.service.ts',
    className: 'KeyCortexEventBusService',
    methods: ['publish', 'emit'],
    stores: ['BusinessEvent', 'CognitiveEvent'],
    dataClasses: ['MIXED'],
    followUp: 'RR-CORTEX-BUS-BACKPRESSURE',
    notes: 'Publishes cortex bus events and persists audit rows to business_events and cognitive_events.',
  },
  {
    file: 'modules/key-cortex/key-cortex-learning.service.ts',
    className: 'KeyCortexLearningService',
    methods: ['recordObservation', 'recordOutcome', 'recordFeedback'],
    stores: ['CognitionMemory'],
    dataClasses: ['PERSONAL'],
    followUp: 'MEM-CLASS-COLUMNS',
    notes: 'Persists observations, tool execution outcomes (userResponse=no_action, metadata.category=execution_patterns), and explicit user feedback into cognition_memories.',
  },
];

export const DORMANT_MEMORY_PATHS: readonly DormantMemoryPathEntry[] = [
  {
    file: 'modules/key-cortex/unified-memory-writer.service.ts',
    className: 'UnifiedMemoryWriterService',
    methodName: 'storePreference',
    reason: 'Accepts a userId and writes user_preference into AiMemory, which has no userId column (risk of cross-member overwrite/leak if ever called).',
    followUp: 'MEM-CLASS-COLUMNS, D-130',
  },
  {
    file: 'modules/key-cortex/key-cortex-memory.service.ts',
    className: 'KeyCortexMemoryService',
    methodName: 'storePreference',
    reason: 'Delegates user-scoped preference writes with userId into UnifiedMemoryWriterService -> AiMemory, which cannot isolate rows per member.',
    followUp: 'MEM-CLASS-COLUMNS, D-130',
  },
  {
    file: 'modules/key-cortex/key-cortex-memory.service.ts',
    className: 'KeyCortexMemoryService',
    methodName: 'recordDecision',
    reason: 'Passes userId into KeyCortexMemoryService.store -> AiMemory (successful_action/failed_attempt), which has no userId column to isolate per-member decisions.',
    followUp: 'MEM-CLASS-COLUMNS, D-130',
  },
  {
    file: 'modules/key-cortex/key-cortex-memory.service.ts',
    className: 'KeyCortexMemoryService',
    methodName: 'detectPreferences',
    reason: 'Passes userId into KeyCortexMemoryService.store -> AiMemory (communication_style), which has no userId column and would overwrite preferences across members.',
    followUp: 'MEM-CLASS-COLUMNS, D-130',
  },
  {
    file: 'modules/key-cortex/key-cortex-conversation.service.ts',
    className: 'KeyCortexConversationService',
    methodName: 'addMessage',
    reason: 'Passes session.userId into KeyCortexMemoryService.store (AiMemory) for communication_style messages; AiMemory has no userId column.',
    followUp: 'MEM-CLASS-COLUMNS, D-130',
  },
];
