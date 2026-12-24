/**
 * FU-PIPELINE-STEP-LOG-PERSIST:
 * KEY query pipeline step logs (`STEP_*`, `STREAM_*`, `PROCESS_QUERY_ERROR`) and
 * `KeyCortexReasoningService` learning logs (`INTERACTION_LEARNED`) must carry their
 * businessId and a valid `BusinessEventType.SYSTEM_EVENT` so the real
 * `KeyCortexEventService.logEvent()` persists them to `business_events` instead of
 * refusing them with `KeyObservationRefusedError`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BusinessEventType } from '@prisma/client';
import { KeyCortexQueryPipelineService } from '../key-cortex-query-pipeline.service';
import { KeyCortexReasoningService } from '../key-cortex-reasoning.service';
import { KeyCortexEventService, KEY_OBSERVATION_SOURCE } from '../key-cortex-event.service';
import { KeyCortexQualityService } from '../key-cortex-quality.service';
import { KeyCortexMemoryRetrievalService } from '../key-cortex-memory-retrieval.service';
import { AdaptiveRouterService } from '../adaptive-router.service';
import type { CortexQuery } from '../key-cortex.types';

interface RecordedEventRow {
  businessId: string;
  eventType: BusinessEventType;
  subjectType: string;
  subjectId: string;
  actorType: string;
  actorId: string;
  action: string;
  source: string;
  metadata: Record<string, unknown>;
  sessionId: string | null;
  correlationId: string | null;
}

function makeRealEventServiceHarness(businessId: string) {
  const persisted: RecordedEventRow[] = [];

  const db = {
    user: {
      findUnique: vi.fn().mockResolvedValue({ id: 'user-1', role: 'USER', bannedAt: null, deletedAt: null }),
    },
    business: {
      findUnique: vi.fn().mockResolvedValue({ id: businessId, ownerId: 'user-1', deletedAt: null }),
    },
    membership: {
      findFirst: vi.fn().mockResolvedValue({ id: 'mem-1', role: 'OWNER', scopes: null, userId: 'user-1', businessId }),
      findUnique: vi.fn().mockResolvedValue({ id: 'mem-1', role: 'OWNER', scopes: null, userId: 'user-1', businessId }),
    },
    contact: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
    },
    businessEvent: {
      create: vi.fn(async ({ data }: { data: RecordedEventRow }) => {
        persisted.push(data);
        return { id: `be_${persisted.length}`, ...data, createdAt: new Date() };
      }),
    },
  };
  const prisma = { ...db, client: db };

  // REAL KeyCortexEventService — exercises requireBusiness(), EVENT_TYPES check,
  // withoutForgottenPersonalData(), observationMetadata(), and businessEvent.create().
  const eventService = new KeyCortexEventService(prisma as never);
  const logEventSpy = vi.spyOn(eventService, 'logEvent');

  const modelGateway = {
    complete: vi.fn().mockResolvedValue({
      content: 'Pipeline answer',
      provider: 'openai',
      model: 'gpt-4o',
      usage: { totalTokens: 15, estimatedCost: 0.001 },
      fallbackUsed: false,
    }),
    streamComplete: vi.fn().mockImplementation(async function* () {
      yield { content: 'Streamed answer', provider: 'openai', model: 'gpt-4o' };
    }),
    trackAndComplete(bizId: string, _u: unknown, _f: string, req: Record<string, unknown>) {
      return this.complete({ businessId: bizId, ...req });
    },
    trackAndStream(bizId: string, _u: unknown, _f: string, req: Record<string, unknown>) {
      return this.streamComplete({ businessId: bizId, ...req });
    },
  };

  const redis = { get: vi.fn().mockResolvedValue(null), setex: vi.fn().mockResolvedValue(undefined) };

  const personalityService = {
    getPersonalityConfig: vi.fn().mockReturnValue({ persona: 'jarvis', temperature: 0.5 }),
    buildSystemPrompt: vi.fn().mockReturnValue('You are KEY.'),
    buildValueBlock: vi.fn().mockResolvedValue(''),
    classifyPersona: vi.fn().mockResolvedValue(undefined),
    selectTone: vi.fn().mockResolvedValue({ tone: '', temperatureAdjustment: 0 }),
  };

  const contextService = {
    buildContextSnapshot: vi.fn().mockResolvedValue({
      businessId,
      genomeStage: 'startup',
      executiveReadiness: 50,
    }),
    formatContextForPrompt: vi.fn().mockReturnValue('Context'),
  };

  const actionsService = {
    buildToolDefinitions: vi.fn().mockResolvedValue([]),
    executeActions: vi.fn().mockResolvedValue([]),
  };

  const session = {
    id: `sess_${businessId}`,
    businessId,
    userId: 'user-1',
    persona: 'jarvis' as const,
    messages: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const sessionService = {
    getOrCreateSession: vi.fn().mockResolvedValue(session),
    generateId: vi.fn().mockReturnValue('msg-1'),
    saveMessage: vi.fn().mockResolvedValue(undefined),
    updateSessionCognitionMetadata: vi.fn().mockResolvedValue(undefined),
    updateRunningSummary: vi.fn().mockResolvedValue(undefined),
  };

  const promptContextService = {
    buildMemoryContext: vi.fn().mockResolvedValue({}),
    buildMessages: vi.fn().mockReturnValue([{ role: 'system', content: 'You are KEY.' }]),
  };

  const toolLoopService = {
    handleToolCalls: vi.fn().mockResolvedValue(undefined),
  };

  const actionDetectionService = {
    detectActions: vi.fn().mockReturnValue([]),
  };

  const suggestionService = { generateSuggestions: vi.fn().mockResolvedValue([]) };
  const genomeContextService = { getGenomeEnrichedContext: vi.fn().mockResolvedValue(null) };
  const systemPromptService = {
    buildV2SystemPrompt: vi.fn().mockReturnValue('V2 prompt'),
    buildV3SystemPrompt: vi.fn().mockReturnValue('V3 prompt'),
    enrichSnapshotFromV2: vi.fn(),
    enrichSnapshotFromGenome: vi.fn(),
  };
  const structuredOutputService = {
    classifyTaskCategory: vi.fn().mockReturnValue('general'),
    buildStructuredOutputInstructions: vi.fn().mockReturnValue(''),
    parseStructuredResponse: vi.fn().mockReturnValue({
      role: 'assistant',
      recommendation: undefined,
      confidence: 80,
    }),
  };
  const moodDetectionService = { detectMood: vi.fn().mockReturnValue('casual') };

  const memoryRetrieval = new KeyCortexMemoryRetrievalService({
    retrieveContext: vi.fn().mockResolvedValue([]),
    retrieveEpisodicContext: vi.fn().mockResolvedValue([]),
  } as never);

  const router = {
    route: vi.fn().mockResolvedValue({
      taskCategory: 'general',
      layers: ['reasoning'],
      promptVariant: 'standard',
      includeGenomeContext: false,
      includeMemoryContext: false,
      includeActions: true,
      complexity: 'simple',
      domain: 'general',
      urgency: 'low',
      emotionalWeight: 'low',
      timeHorizon: 'tactical',
      dataRequirement: 'none',
    }),
  } as unknown as AdaptiveRouterService;

  const connectorService = { getAllCapabilities: vi.fn().mockReturnValue([]) };
  const commandService = {
    parseIntent: vi.fn().mockResolvedValue([]),
    toConnectorCommand: vi.fn(),
  };
  const executorService = {
    executeBatch: vi.fn().mockResolvedValue({
      results: [],
      totalCommands: 0,
      successCount: 0,
      failureCount: 0,
      stoppedEarly: false,
    }),
    executeWithApproval: vi.fn(),
    logExecution: vi.fn().mockResolvedValue(undefined),
  };
  const autonomyOrchestrator = {
    evaluate: vi.fn().mockResolvedValue({
      allowed: true,
      requiresApproval: false,
      tier: 'full',
      reason: 'allowed',
    }),
  };
  const qualityService = {
    checkSafety: vi.fn().mockResolvedValue({
      safe: true,
      severity: 'none',
      flags: [],
    }),
  } as unknown as KeyCortexQualityService;

  const pipeline = new KeyCortexQueryPipelineService(
    modelGateway as never,
    prisma as never,
    redis as never,
    personalityService as never,
    contextService as never,
    actionsService as never,
    sessionService as never,
    promptContextService as never,
    toolLoopService as never,
    actionDetectionService as never,
    suggestionService as never,
    genomeContextService as never,
    systemPromptService as never,
    structuredOutputService as never,
    moodDetectionService as never,
    memoryRetrieval,
    router,
    connectorService as never,
    commandService as never,
    executorService as never,
    undefined,
    undefined,
    eventService,
    undefined,
    undefined,
    undefined,
    autonomyOrchestrator as never,
    undefined,
    undefined,
    qualityService,
    undefined,
  );

  const pipelineLogger = (pipeline as unknown as {
    logger: Record<'error' | 'warn' | 'log' | 'debug', (...args: unknown[]) => void>;
  }).logger;
  for (const level of ['error', 'warn', 'log', 'debug'] as const) {
    vi.spyOn(pipelineLogger, level).mockImplementation(() => undefined);
  }

  return {
    pipeline,
    eventService,
    logEventSpy,
    persisted,
    session,
  };
}

describe('FU-PIPELINE-STEP-LOG-PERSIST: KEY query pipeline & reasoning step logs persist with businessId', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('processQuery persists STEP_* observations through real KeyCortexEventService under query.businessId without leaking raw query text', async () => {
    const { pipeline, persisted, logEventSpy } = makeRealEventServiceHarness('biz_step_1');
    const query: CortexQuery = {
      businessId: 'biz_step_1',
      userId: 'user-1',
      text: 'Private customer phone 868-555-0199 needs a callback',
    };

    await pipeline.processQuery(query, {
      integrationV2Enabled: true,
      genomeV3Enabled: false,
    });

    expect(logEventSpy).toHaveBeenCalled();
    const actions = persisted.map((row) => row.action);
    expect(actions).toContain('STEP_1_RECEIVE_QUERY');
    expect(actions).toContain('STEP_1A_SAFETY_DECISION');
    expect(actions).toContain('STEP_1B_ADAPTIVE_ROUTE');
    expect(actions).toContain('STEP_4_PARSE_INTENT');
    expect(actions).toContain('STEP_5_CHECK_AUTONOMY');
    expect(actions).toContain('STEP_7_BUILD_PROMPT');
    expect(actions).toContain('STEP_8_AI_REASONING');
    expect(actions).toContain('STEP_12_LOG_COMPLETE');

    const correlationIds = new Set(persisted.map((row) => row.correlationId));
    expect(correlationIds.size).toBe(1);
    const [corr] = [...correlationIds];
    expect(corr).toMatch(/^corr_/);

    for (const row of persisted) {
      expect(row.businessId).toBe('biz_step_1');
      expect(row.eventType).toBe(BusinessEventType.SYSTEM_EVENT);
      expect(row.source).toBe(KEY_OBSERVATION_SOURCE);
      expect(row.actorId).toBe('KeyCortexReasoningService');
      // observationMetadata must never persist raw user prompt text
      expect(JSON.stringify(row.metadata)).not.toContain('868-555-0199');
    }
  });

  it('streamQuery persists STEP_1A_SAFETY_DECISION and STREAM_QUERY_COMPLETE through real KeyCortexEventService under query.businessId', async () => {
    const { pipeline, persisted, session } = makeRealEventServiceHarness('biz_step_2');
    const query: CortexQuery = {
      businessId: 'biz_step_2',
      userId: 'user-1',
      text: 'Summarize my schedule for tomorrow',
    };

    for await (const chunk of pipeline.streamQuery(query, {
      integrationV2Enabled: true,
      genomeV3Enabled: false,
    })) {
      void chunk;
    }

    const actions = persisted.map((row) => row.action);
    expect(actions).toContain('STEP_1A_SAFETY_DECISION');
    expect(actions).toContain('STREAM_QUERY_COMPLETE');

    const completeRow = persisted.find((row) => row.action === 'STREAM_QUERY_COMPLETE');
    expect(completeRow).toMatchObject({
      businessId: 'biz_step_2',
      eventType: BusinessEventType.SYSTEM_EVENT,
      source: KEY_OBSERVATION_SOURCE,
      sessionId: session.id,
    });
  });

  it('KeyCortexReasoningService.learnFromInteraction persists INTERACTION_LEARNED when businessId is present and fails closed when omitted', async () => {
    const { eventService, persisted } = makeRealEventServiceHarness('biz_step_3');
    const reasoning = Object.create(KeyCortexReasoningService.prototype) as KeyCortexReasoningService;
    Object.assign(reasoning as unknown as Record<string, unknown>, {
      logger: {
        error: vi.fn(),
        warn: vi.fn(),
        log: vi.fn(),
        debug: vi.fn(),
      },
      prisma: {
        client: {
          keyInteractionFeedback: { create: vi.fn().mockResolvedValue({ id: 'fb_1' }) },
        },
      },
      redis: {
        getJson: vi.fn().mockResolvedValue(null),
        setJson: vi.fn().mockResolvedValue(undefined),
      },
      eventService,
      interactionService: { learnFromInteraction: vi.fn().mockResolvedValue(undefined) },
      genomeV3Enabled: false,
      genomeBridgeService: undefined,
    });

    await reasoning.learnFromInteraction('sess_learn_1', {
      sessionId: 'sess_learn_1',
      query: 'Follow up with Acme',
      response: 'Created follow-up task for Acme.',
      userRating: 5,
      actionsTaken: ['create_task'],
      actionsSkipped: [],
      metadata: { businessId: 'biz_step_3' },
    });

    expect(persisted).toHaveLength(1);
    expect(persisted[0]).toMatchObject({
      businessId: 'biz_step_3',
      eventType: BusinessEventType.SYSTEM_EVENT,
      source: KEY_OBSERVATION_SOURCE,
      action: 'INTERACTION_LEARNED',
      sessionId: 'sess_learn_1',
    });

    // Negative control: omitting businessId still fails closed in KeyCortexEventService (0 new rows written)
    await reasoning.learnFromInteraction('sess_learn_2', {
      sessionId: 'sess_learn_2',
      query: 'Check status',
      response: 'Checked.',
      userRating: 4,
      actionsTaken: [],
      actionsSkipped: [],
    });
    expect(persisted).toHaveLength(1);
  });
});
