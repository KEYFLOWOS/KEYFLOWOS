import { logNonFatalError } from '../../core/observability/non-fatal-error';
import { Injectable, Logger, Inject, Optional } from '@nestjs/common';
import type { GatewayToolDefinition } from '../ai/model-gateway.service';
import { AiUsageService } from '../ai/ai-usage.service';
import { resolveKeyToolSight } from '../ai/key-tool-sight';
import { PrismaService } from '../../core/prisma/prisma.service';
import { RedisService } from '../../core/redis/redis.service';
import { CortexQuery, CortexResponse, CortexStreamChunk, CortexMessage, CortexSession, CortexContextSnapshot, CortexProvider, CortexActionResult, CortexPersona } from './key-cortex.types';
import { KeyCortexPersonalityService } from './key-cortex-personality.service';
import { KeyCortexContextService, snapshotForViewer } from './key-cortex-context.service';
import { v2ContextForReader } from './genome-read-projections';
import { KeyCortexActionsService } from './key-cortex-actions.service';
import { AdaptiveRouterService, RouteDecision } from './adaptive-router.service';
import { KeyCortexToolRegistryService } from './key-cortex-tool-registry.service';
import { KeyCortexLifecycleService } from './key-cortex-lifecycle.service';
import { KeyCortexConnectorService } from './key-cortex-connector.service';
import { KeyCortexCommandService } from './key-cortex-command.service';
import { KeyCortexExecutorService } from './key-cortex-executor.service';
import type { ConnectorCommand } from './key-cortex-connector.types';
import { mapCortexBatchResult, unverifiedCortexBatchAction } from './key-cortex-batch-result.mapper';
import { KeyCortexContextV2Service } from './key-cortex-context-v2.service';
import { KeyCortexGenomeBridgeService, AutonomyCheck } from './key-cortex-genome-bridge.service';
import { AutonomyOrchestratorService } from '../key-autonomy/autonomy-orchestrator.service';
import { KeyCortexPlannerService } from './key-cortex-planner.service';
import type { AutonomyVerdict } from '../key-autonomy/autonomy-orchestrator.types';
import { KeyCortexMemoryRetrievalService } from './key-cortex-memory-retrieval.service';
import { KeyCortexEventService } from './key-cortex-event.service';
import { KeyProactiveEngineService } from './key-proactive-engine.service';
import { TrustExplanationService } from './trust-explanation.service';
import { KeyCortexLearningService } from './key-cortex-learning.service';
import { loadLearnedPreferencesBlock } from './learned-preferences-prompt';
import { KeyCortexSessionService } from './key-cortex-session.service';
import { KeyCortexPromptContextService } from './key-cortex-prompt-context.service';
import { LEVEL_RANK, rankOf } from '../../core/authority/module-vocabulary';
import { genomeContextForReader, rankedRecommendationsForReader } from './genome-context-for-reader';
import type { CortexMemberAuthority } from './key-cortex.controller';
import { KeyCortexToolLoopService } from './key-cortex-tool-loop.service';
import { KeyCortexActionDetectionService } from './key-cortex-action-detection.service';
import { KeyCortexStructuredOutputService } from './key-cortex-structured-output.service';
import { KeyCortexExpertiseLensService } from './key-cortex-expertise-lens.service';
import { KeyCortexMoodDetectionService } from './key-cortex-mood-detection.service';
import { KeyCortexSuggestionService } from './key-cortex-suggestion.service';
import { KeyCortexGenomeContextService } from './key-cortex-genome-context.service';
import { KeyCortexSystemPromptService } from './key-cortex-system-prompt.service';
import { KeyCortexQualityService } from './key-cortex-quality.service';
import { type InputSafetyPolicyDecision } from './key-cortex-input-safety-policy';
import { GenomeEnrichedContext, GenomeRecommendation } from './key-cortex-reasoning.types';
import type { MemoryFragment } from './unified-memory.types';
import { KeyCortexQueryProcessDelegate, type KeyCortexQueryProcessHost } from './delegates/key-cortex-query-process.delegate';
import { KeyCortexQueryGovernanceDelegate, type KeyCortexQueryGovernanceHost } from './delegates/key-cortex-query-governance.delegate';

/**
 * What the autonomy authority made of one parsed command (V1-02 review
 * repair). Only 'executable' commands reach the executor; the rest are settled
 * without executing them (settleUnexecutedCommands).
 */
export type ParsedCommandDecision<C> = {
  command: C;
  disposition: 'executable' | 'approval_required' | 'denied' | 'failed_closed';
  reason: string;
};

/** How many memory fragments a chat turn's system prompt carries (processQuery and its stream path). */
export const CHAT_MEMORY_FRAGMENTS = 10;

/**
 * W10-CORTEX-CHAT-SCOPE review CR-W10CCS-1: what chatMemoryFragments asks for on top of
 * CHAT_MEMORY_FRAGMENTS, so that what it leaves out does not empty the prompt's memory block (the
 * headroom rule of buildMemoryContext): the tool-call records of the business-wide stores
 * (UnifiedMemoryRetrievalService reads at most 50 business_events and 50 cognitive_events, which rank
 * highest on recency in an active business) and the cognition memory of anyone but the reader (it
 * reads at most 50 rows; review SEC-W10CCS-R2).
 */
export const CHAT_MEMORY_HEADROOM = 150;

/** The tool a model tool call names, or '' for a call that names none. */
export function toolCallName(call: unknown): string {
  const name = (call as { function?: { name?: unknown } } | null)?.function?.name;
  return typeof name === 'string' ? name : '';
}

/**
 * KeyCortexQueryPipelineService
 *
 * Implements the full v3 genome-aware query pipeline (non-streaming and SSE
 * streaming). This is the heavy-lifting counterpart to the thin
 * KeyCortexReasoningService orchestrator.
 */
/** The per-turn memo of readsRevenue, keyed by the turn's query object (nothing is written on the query). */
const READS_REVENUE = new WeakMap<object, Promise<boolean>>();

/** The per-turn memo of the turn's member authority, keyed by the turn's query object. */
export const MEMBER_AUTHORITY = new WeakMap<object, Promise<CortexMemberAuthority | null>>();

@Injectable()
export class KeyCortexQueryPipelineService {
  private readonly logger = new Logger(KeyCortexQueryPipelineService.name);

  private readonly MAX_CONTEXT_TOKENS: number;

  constructor(
    @Inject(AiUsageService)
    private readonly aiUsage: AiUsageService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly personalityService: KeyCortexPersonalityService,
    private readonly contextService: KeyCortexContextService,
    private readonly actionsService: KeyCortexActionsService,
    private readonly sessionService: KeyCortexSessionService,
    private readonly promptContextService: KeyCortexPromptContextService,
    private readonly toolLoopService: KeyCortexToolLoopService,
    private readonly actionDetectionService: KeyCortexActionDetectionService,
    private readonly suggestionService: KeyCortexSuggestionService,
    private readonly genomeContextService: KeyCortexGenomeContextService,
    private readonly systemPromptService: KeyCortexSystemPromptService,
    private readonly structuredOutputService: KeyCortexStructuredOutputService,
    private readonly moodDetectionService: KeyCortexMoodDetectionService,
    @Optional()
    @Inject(KeyCortexMemoryRetrievalService)
    private readonly memoryRetrieval?: KeyCortexMemoryRetrievalService,
    @Optional()
    @Inject(AdaptiveRouterService)
    private readonly adaptiveRouter?: AdaptiveRouterService,
    @Optional()
    @Inject(KeyCortexConnectorService)
    private readonly connectorService?: KeyCortexConnectorService,
    @Optional()
    @Inject(KeyCortexCommandService)
    private readonly commandService?: KeyCortexCommandService,
    @Optional()
    @Inject(KeyCortexExecutorService)
    private readonly executorService?: KeyCortexExecutorService,
    @Optional()
    @Inject(KeyCortexContextV2Service)
    private readonly contextV2Service?: KeyCortexContextV2Service,
    @Optional()
    @Inject(KeyCortexGenomeBridgeService)
    private readonly genomeBridgeService?: KeyCortexGenomeBridgeService,
    @Optional()
    @Inject(KeyCortexEventService)
    private readonly eventService?: KeyCortexEventService,
    @Optional()
    @Inject(KeyProactiveEngineService)
    private readonly proactive?: KeyProactiveEngineService,
    @Optional()
    @Inject(TrustExplanationService)
    private readonly trustExplanation?: TrustExplanationService,
    @Optional()
    @Inject(KeyCortexLearningService)
    private readonly learningService?: KeyCortexLearningService,
    @Optional()
    @Inject(AutonomyOrchestratorService)
    private readonly autonomyOrchestrator?: AutonomyOrchestratorService,
    @Optional()
    @Inject(KeyCortexToolRegistryService)
    private readonly toolRegistry?: KeyCortexToolRegistryService,
    @Optional()
    @Inject(KeyCortexLifecycleService)
    private readonly lifecycle?: KeyCortexLifecycleService,
    @Optional()
    @Inject(KeyCortexQualityService)
    private readonly qualityService?: KeyCortexQualityService,
    @Optional()
    @Inject(KeyCortexPlannerService)
    private readonly planner?: KeyCortexPlannerService,
    @Optional()
    @Inject(KeyCortexExpertiseLensService)
    private readonly expertiseLens?: KeyCortexExpertiseLensService,
  ) {
    this.MAX_CONTEXT_TOKENS = parseInt(
      process.env.KEY_CORTEX_MAX_CONTEXT_TOKENS ?? '8000',
      10,
    );
  }

  private _processDelegate?: KeyCortexQueryProcessDelegate;
  private get processDelegate(): KeyCortexQueryProcessDelegate {
    return (this._processDelegate ??= new KeyCortexQueryProcessDelegate(this as unknown as KeyCortexQueryProcessHost));
  }

  private _governanceDelegate?: KeyCortexQueryGovernanceDelegate;
  private get governanceDelegate(): KeyCortexQueryGovernanceDelegate {
    return (this._governanceDelegate ??= new KeyCortexQueryGovernanceDelegate(this as unknown as KeyCortexQueryGovernanceHost));
  }

  async processQuery(
    query: CortexQuery,
    flags: { integrationV2Enabled: boolean; genomeV3Enabled: boolean },
  ): Promise<CortexResponse> {
    return this.processDelegate.processQuery(query, flags);
  }

  async *streamQuery(
    query: CortexQuery,
    flags: { integrationV2Enabled: boolean; genomeV3Enabled: boolean },
  ): AsyncGenerator<CortexStreamChunk> {
    const startTime = Date.now();
    const correlationId = this.generateCorrelationId();

    this.logger.log(
      `[streamQuery][${correlationId}] business=${query.businessId} user=${query.userId} stream=true v2=${flags.integrationV2Enabled} v3=${flags.genomeV3Enabled}`,
    );

    const safetyCheck = await this.runSafetyCheck(query.text, query.businessId, correlationId);
    if (safetyCheck.blocked) {
      yield { type: 'text_delta', content: this.buildBlockedMessage(safetyCheck.reason) };
      yield { type: 'done' };
      return;
    }
    const toolsWithheld = safetyCheck.withholdTools;

    try {
      const session = await this.sessionService.getOrCreateSession(query);

      let turnIdentity:
        | {
            correlationId: string;
            sessionId: string;
            commandId: string;
            businessId: string;
            userId?: string | null;
          }
        | undefined;
      if (this.lifecycle) {
        try {
          const { identity } = await this.lifecycle.startTurn({
            businessId: query.businessId,
            userId: query.userId,
            sessionId: session.id,
            rawInput: query.text,
            mode: query.enableActions ? 'do' : 'ask',
            persona: query.persona,
            provider: query.provider,
          });
          turnIdentity = identity;
        } catch (err: any) {
          this.logger.warn(
            `[streamQuery][${correlationId}] Lifecycle startTurn failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      const routeDecision: RouteDecision = this.adaptiveRouter
        ? await this.adaptiveRouter.route(query, session, session.messages.slice(-10))
        : {
            taskCategory: this.structuredOutputService.classifyTaskCategory(query),
            layers: ['reasoning', 'ethics'],
            promptVariant: 'standard',
            includeGenomeContext: true,
            includeMemoryContext: true,
            includeActions: query.enableActions ?? false,
            complexity: 'moderate',
            domain: 'general',
            urgency: 'low',
            emotionalWeight: 'low',
            timeHorizon: 'tactical',
            dataRequirement: 'none',
          };

      let genomeContext: GenomeEnrichedContext | null = null;
      if (
        routeDecision.includeGenomeContext &&
        flags.genomeV3Enabled &&
        this.genomeBridgeService
      ) {
        try {
          const [loadedGenome, readsRevenue] = await Promise.all([
            this.genomeContextService.getGenomeEnrichedContext(query.businessId),
            this.readsRevenue(query),
          ]);
          genomeContext = genomeContextForReader(loadedGenome, readsRevenue);
        } catch (__nfErr) { logNonFatalError('key-cortex-query-pipeline.service', __nfErr);
          // Non-critical
        }
      }

      let contextSnapshot =
        await this.contextService.buildContextSnapshot(query.businessId);

      let v2Context: any;
      if (flags.integrationV2Enabled && this.contextV2Service) {
        try {
          const v2ReaderCtx = await this.readerContextForQuery(query, 'v2ContextStream');
          v2Context = await this.contextV2Service.getFullContext(query.businessId, v2ReaderCtx);
          this.systemPromptService.enrichSnapshotFromV2(contextSnapshot, v2Context);
        } catch (__nfErr) { logNonFatalError('key-cortex-query-pipeline.service', __nfErr);
          // Non-critical
        }
      }

      if (genomeContext) {
        this.systemPromptService.enrichSnapshotFromGenome(
          contextSnapshot,
          genomeContext,
        );
      }
      // FU-GENOME-REVENUE-CLASSIFIER (review BLOCKING-1 / MAJOR-1; D-233, KC-SEC-3): every prompt this turn
      // builds (V3, V2, the personality's business context block, formatContextForPrompt) and the answer's
      // contextUsed read the snapshot as this reader may see it: no revenue figure, pending-invoice count or
      // finance or sales DNA score for a reader without revenue read.
      const canReadRevenue = await this.readsRevenue(query);
      contextSnapshot = snapshotForViewer(contextSnapshot, canReadRevenue);
      if (v2Context) {
        v2Context = v2ContextForReader(v2Context, canReadRevenue);
      }

      let detectedPersona: CortexPersona | undefined;
      if (!query.persona) {
        try {
          detectedPersona =
            (await this.personalityService.classifyPersona(
              query.text,
              query.businessId,
            )) ?? undefined;
        } catch (err: any) {
          this.logger.warn(
            `[streamQuery][${correlationId}] Persona classification failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      const persona: CortexPersona =
        query.persona ?? detectedPersona ?? session.persona ?? 'jarvis';
      const personalityConfig =
        this.personalityService.getPersonalityConfig(persona);

      let toneInfo: { tone: string; temperatureAdjustment: number } = {
        tone: '',
        temperatureAdjustment: 0,
      };
      try {
        toneInfo = await this.personalityService.selectTone(
          query.text,
          persona,
          query.mood,
        );
      } catch (err: any) {
        this.logger.warn(
          `[streamQuery][${correlationId}] Tone selection failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }

      let systemPrompt: string;
      if (flags.genomeV3Enabled && genomeContext) {
        systemPrompt = this.systemPromptService.buildV3SystemPrompt(
          persona,
          contextSnapshot,
          v2Context,
          genomeContext,
          // Projected for the reader from the cached ranked pool (D-235 rounds 6, 9): no ranking per turn.
          genomeContext.recommendations.slice(0, 5),
          false,
        );
      } else if (flags.integrationV2Enabled) {
        systemPrompt = this.systemPromptService.buildV2SystemPrompt(
          persona,
          contextSnapshot,
          v2Context,
          false,
        );
      } else {
        systemPrompt = this.personalityService.buildSystemPrompt(
          persona,
          contextSnapshot,
        );
      }

      const taskCategory = routeDecision.taskCategory;
      const structuredInstructions =
        this.structuredOutputService.buildStructuredOutputInstructions();
      let enrichedSystemPrompt = systemPrompt.includes('=== RESPONSE FORMAT ===')
        ? systemPrompt
        : `${systemPrompt}\n\n${structuredInstructions}`;

      const streamLearnedPrefs = await loadLearnedPreferencesBlock(
        this.prisma?.client,
        query.businessId,
      );
      if (streamLearnedPrefs) {
        enrichedSystemPrompt += `\n\n${streamLearnedPrefs}`;
      }

      enrichedSystemPrompt += `\nUse a ${routeDecision.promptVariant} reasoning style.`;
      if (routeDecision.promptTemplate) {
        enrichedSystemPrompt += `\n${routeDecision.promptTemplate}`;
      }
      if (toneInfo.tone) {
        enrichedSystemPrompt += `\nAdopt a ${toneInfo.tone} tone.`;
      }

      let streamMemoryFragments: MemoryFragment[] = [];
      if (routeDecision.includeMemoryContext && this.memoryRetrieval) {
        try {
          streamMemoryFragments = await this.chatMemoryFragments(query);
        } catch (__nfErr) { logNonFatalError('key-cortex-query-pipeline.service', __nfErr);
          // Non-critical
        }
      }

      if (streamMemoryFragments.length > 0) {
        enrichedSystemPrompt += `\n\n${this.formatMemoryContextBlock(streamMemoryFragments)}`;
      }

      const baseTemperature =
        routeDecision.temperatureOverride ?? personalityConfig.temperature;
      const effectiveTemperature = Math.max(
        0,
        Math.min(2, baseTemperature + toneInfo.temperatureAdjustment),
      );

      // W11-CORTEX-MEMORY-COGNITION review SEC-W11MC-1 (D-130): read for the requester, as chatMemoryFragments is.
      const memoryContext = await this.promptContextService.buildMemoryContext(
        query.businessId,
        session,
        query.userId,
      );
      const messages = this.promptContextService.buildMessages(
        query,
        contextSnapshot,
        enrichedSystemPrompt,
        session,
        memoryContext,
      );

      yield {
        type: 'thought',
        thought: genomeContext
          ? this.genomeStreamThought(contextSnapshot.genomeStage, genomeContext, await this.readsRevenue(query))
          : `Analyzing context for ${contextSnapshot.genomeStage ? `${contextSnapshot.genomeStage} stage ` : ''}business${flags.integrationV2Enabled ? ' with full module awareness' : ''}...`,
      };

      let accumulatedText = '';
      let finalProvider: CortexProvider = query.provider ?? 'openai';
      let finalModel = '';
      let fallbackUsed = false;
      let fallbackProvider: string | undefined;

      const stream = this.aiUsage.trackAndStream(
        query.businessId,
        query.userId,
        'flow_chat_stream',
        {
          taskCategory,
          messages,
          temperature: effectiveTemperature,
          maxTokens: routeDecision.maxTokensOverride ?? this.MAX_CONTEXT_TOKENS,
          tools: !toolsWithheld && routeDecision.includeActions
            ? (this.toolRegistry?.buildGatewayDefinitions(undefined, await resolveKeyToolSight(this.prisma, query.businessId)) ??
               ((await this.actionsService.buildToolDefinitions(
                 query.businessId,
               )) as unknown as GatewayToolDefinition[]))
            : undefined,
        },
      );

      const toolCallBuffers = new Map<
        number,
        { id?: string; name?: string; arguments: string }
      >();
      let streamError: string | undefined;

      for await (const chunk of stream) {
        if (chunk.provider) finalProvider = chunk.provider as CortexProvider;
        if (chunk.model) finalModel = chunk.model;
        if (chunk.fallbackUsed !== undefined) fallbackUsed = chunk.fallbackUsed;
        if (chunk.fallbackProvider) fallbackProvider = chunk.fallbackProvider;

        if (chunk.content) {
          accumulatedText += chunk.content;
          yield {
            type: 'text_delta',
            content: chunk.content,
          };
        }

        if (chunk.toolCall) {
          const { index, id, name, argumentsDelta } = chunk.toolCall;
          let entry = toolCallBuffers.get(index);
          if (!entry) {
            entry = { arguments: '' };
            toolCallBuffers.set(index, entry);
          }
          if (id) entry.id = id;
          if (name) entry.name = name;
          if (argumentsDelta) entry.arguments += argumentsDelta;

          // P161 R2 (security review F4): with tools withheld none was offered and none runs,
          // so a provider tool call is not shown to the client either.
          if (entry.name && !toolsWithheld) {
            let params: Record<string, unknown> = {};
            try {
              params = JSON.parse(entry.arguments);
            } catch (__nfErr) { logNonFatalError('key-cortex-query-pipeline.service', __nfErr);
              params = { raw: entry.arguments };
            }
            yield {
              type: 'tool_call',
              toolCall: {
                name: entry.name,
                params,
              },
            };
          }
        }

        // Review SEC-1: an error chunk stops the stream whatever its message
        // (a provider that threw new Error() yields an empty one).
        if (chunk.type === 'error' || chunk.error) {
          streamError = chunk.error || 'The model stream failed';
          yield {
            type: 'error',
            error: streamError,
          };
          break;
        }
      }

      // RR-STREAM-ERROR-NO-EFFECTS (D-261): a model stream that ended in an
      // error has no effects. Its collected tool calls are not run, no command
      // is parsed from its partial text, and the partial answer is not saved or
      // reported as a completed turn: the stream ends on the error chunk.
      if (streamError !== undefined) {
        this.logger.warn(
          `[streamQuery][${correlationId}] Model stream ended in an error; ${toolCallBuffers.size} collected tool call(s) not run, partial answer discarded`,
        );
        await this.logEvent(correlationId, 'STREAM_QUERY_ERROR', {
          error: streamError,
          partialAnswer: accumulatedText.length > 0 || toolCallBuffers.size > 0,
          discardedToolCalls: toolCallBuffers.size,
          provider: finalProvider,
          model: finalModel,
        });
        return;
      }

      // Execute any streamed tool calls through the same autonomy-checked helper
      // used by the non-streaming path.
      const collectedToolCalls = Array.from(toolCallBuffers.entries())
        .filter(([, tc]) => tc.name)
        .map(([index, tc]) => ({
          id: tc.id ?? `tc_${index}`,
          type: 'function' as const,
          function: {
            name: tc.name!,
            arguments: tc.arguments,
          },
        }));

      if (!toolsWithheld && collectedToolCalls.length > 0 && this.toolLoopService) {
        try {
          // W10-CORTEX-CHAT-SCOPE review SEC-W10CCS-R1 (D-71, D-57): as processQuery (memberToolLoop).
          const toolLoopResult = await this.memberToolLoop({ toolCalls: collectedToolCalls }, query, 'streamQuery', correlationId, (screened) =>
            this.toolLoopService.handleToolCalls(
              screened,
              messages,
              query,
              {
                ...routeDecision,
                temperatureOverride: effectiveTemperature,
              },
              personalityConfig,
              taskCategory,
              turnIdentity,
              this.MAX_CONTEXT_TOKENS,
            ),
          );

          if (toolLoopResult?.content) {
            accumulatedText += `\n\n${toolLoopResult.content}`;
            yield {
              type: 'text_delta',
              content: toolLoopResult.content,
            };
          }

          for (const action of toolLoopResult?.actions ?? []) {
            yield {
              type: 'action_delta',
              action: {
                actionType: action.actionType,
                description: action.description,
                status: action.status,
              },
            };
          }
        } catch (err: any) {
          this.logger.warn(
            `[streamQuery][${correlationId}] Tool loop execution failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      if (this.qualityService && accumulatedText.length > 0) {
        try {
          const quality = await this.qualityService.checkQuality({
            text: accumulatedText,
            taskCategory,
          });
          if (!quality.acceptable) {
            this.logger.warn(
              `[streamQuery][${correlationId}] Quality issues detected: ${quality.issues.join(', ')}`,
            );
          }
        } catch (err: any) {
          this.logger.warn(
            `[streamQuery][${correlationId}] Quality check failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      const detectedActions = !toolsWithheld && query.enableActions
        ? this.actionDetectionService.detectActions(accumulatedText)
        : [];

      if (detectedActions.length > 0) {
        for (const action of detectedActions) {
          yield {
            type: 'action_delta',
            action: {
              actionType: action.actionType,
              description: action.description,
              status: action.status,
              estimatedImpact: action.estimatedImpact,
            },
          };
        }

        let executedActions: CortexActionResult[] = [];
        if (flags.integrationV2Enabled && this.executorService) {
          // V1-02: the commands parsed from the model's text pass the same
          // fail-closed autonomy evaluation as processQuery's before anything
          // reaches the executor. An evaluation that throws, or a verdict that
          // is not usable, leaves none executable; nothing falls back to the
          // legacy executor.
          const detectedCommands = detectedActions.map((a) => ({
            module: 'autopilot' as const,
            action: a.actionType.toLowerCase(),
            parameters: { description: a.description } as Record<string, unknown>,
            requiresApproval: a.requiresApproval === true,
          }));
          const streamAutonomy = await this.evaluateParsedCommandAutonomy(
            detectedCommands,
            query,
            session,
            flags,
            correlationId,
            'streamQuery',
          );
          const { executable } = streamAutonomy;
          // V1-02 review repair (SEC-V102-2): the stream's autonomy outcome is
          // evidenced like processQuery's STEP_5_CHECK_AUTONOMY.
          await this.logEvent(
            correlationId,
            'STREAM_CHECK_AUTONOMY',
            this.autonomyEvidence(detectedCommands.length, streamAutonomy),
          );
          const toStreamConnectorCommand = (
            cmd: (typeof detectedCommands)[number],
          ): ConnectorCommand => ({
            module: cmd.module,
            action: cmd.action,
            parameters: cmd.parameters,
            businessId: query.businessId,
            userId: query.userId,
            source: 'key_cortex' as const,
            timestamp: new Date(),
            correlationId,
          });
          if (executable.length > 0) {
            try {
              const connectorCommands = executable.map(toStreamConnectorCommand);
              const batch = await this.executorService.executeBatch(
                connectorCommands,
                { sourceInfo: { businessId: query.businessId, userId: query.userId } },
              );
              executedActions = mapCortexBatchResult(batch);
              if (batch.stoppedEarly) {
                this.logger.warn(`[streamQuery][${correlationId}] v2 batch stopped early; trailing commands were not attempted`);
              }

              if (flags.genomeV3Enabled && this.genomeBridgeService) {
                for (const action of executedActions) {
                  await (this.genomeBridgeService as any).reportActionOutcome(
                    query.businessId,
                    {
                      actionId: action.actionType,
                      status: action.status,
                      description: action.description,
                      result: action.result ?? {},
                      timestamp: new Date(),
                      correlationId,
                    },
                  );
                }
              }
            } catch (err: unknown) {
              // A completed v2 batch must never be replayed by a legacy backend
              // because result shaping, audit or reporting raised an exception.
              this.logger.error(
                `[streamQuery][${correlationId}] v2 batch outcome unavailable: ${err instanceof Error ? err.message : String(err)}`,
              );
              if (executedActions.length === 0) {
                executedActions = [unverifiedCortexBatchAction()];
              }
            }
          }

          // V1-02 review repair (CR-V102-1, SEC-V102-2): every detected action
          // the gate kept from the executor is settled without executing it
          // (an approval request through the executor's approval flow, or an
          // audited refusal), so each detection-time proposal above gets a
          // follow-up delta backed by a real record.
          executedActions = [
            ...executedActions,
            ...(await this.settleUnexecutedCommands(
              streamAutonomy.decisions
                .filter((decision) => decision.disposition !== 'executable')
                .map((decision) => ({
                  ...decision,
                  command: toStreamConnectorCommand(decision.command),
                })),
              correlationId,
              'streamQuery',
            )),
          ];
        } else {
          executedActions = await this.actionsService.executeActions(
            detectedActions,
            session as any,
          );
        }

        for (const result of executedActions) {
          yield {
            type: 'action_delta',
            action: {
              actionType: result.actionType,
              description: result.description,
              status: result.status,
              ...(result.approvalRequestId
                ? { approvalRequestId: result.approvalRequestId }
                : {}),
            },
          };
        }
      }

      if (genomeContext && genomeContext.signals.length > 0) {
        const urgentSignals = genomeContext.signals.filter(
          (s: any) => s.severity === 'critical' || s.severity === 'high',
        );
        if (urgentSignals.length > 0) {
          yield {
            type: 'thought',
            thought: `Genome alert: ${urgentSignals.length} signal(s) requiring attention — ${urgentSignals.map((s: any) => s.message).join('; ')}`,
          };
        }
      }

      const structured =
        this.structuredOutputService.parseStructuredResponse(accumulatedText);
      const parseState = structured.state ?? 'unstructured';
      const statedConfidence =
        typeof structured.confidence === 'number' &&
        Number.isFinite(structured.confidence)
          ? Math.max(0, Math.min(1, structured.confidence / 100))
          : null;

      const latencyMs = Date.now() - startTime;
      const assistantMessage: CortexMessage = {
        id: this.sessionService.generateId(),
        role: 'assistant',
        content: structured.recommendation || accumulatedText,
        timestamp: new Date(),
        metadata: {
          provider: finalProvider,
          model: finalModel,
          latencyMs,
          mood: query.mood ?? this.moodDetectionService.detectMood(query.text),
          correlationId,
          genomeEnriched: flags.genomeV3Enabled && !!genomeContext,
          role: structured.role,
          parseState,
          ...(statedConfidence !== null
            ? { confidence: statedConfidence }
            : {}),
          taskCategory,
          fallbackUsed,
          fallbackProvider,
        } as any,
      };

      await this.sessionService.saveMessage(session.id, {
        role: 'user',
        content: query.text,
        timestamp: new Date(),
      });
      await this.sessionService.saveMessage(session.id, assistantMessage);

      await this.sessionService.updateSessionCognitionMetadata(session.id, {
        detectedRole: structured.role,
        detectedFunction: taskCategory,
        layersUsed: ['emotion', 'reasoning', 'context', 'ethics'],
        llmCallsMade: 1,
        responseTimeMs: latencyMs,
      });

      if (this.learningService) {
        try {
          const observationConfidence =
            statedConfidence !== null
              ? statedConfidence
              : this.calculateConfidence(
                  assistantMessage.content,
                  contextSnapshot,
                );
          const confidenceSource: 'stated' | 'estimated' =
            statedConfidence !== null ? 'stated' : 'estimated';
          await this.learningService.recordObservation({
            sessionId: session.id,
            businessId: query.businessId,
            userId: query.userId,
            roleId: session.detectedRole,
            functionId: session.detectedFunction,
            query: query.text,
            recommendation: assistantMessage.content,
            confidence: observationConfidence,
            confidenceSource,
            metadata: {
              correlationId,
              taskCategory,
              provider: finalProvider,
              model: finalModel,
              parseState,
            },
          });
        } catch (err: unknown) {
          this.logger.warn(
            `[streamQuery] Learning observation failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      await this.logEvent(correlationId, 'STREAM_QUERY_COMPLETE', {
        sessionId: session.id,
        provider: finalProvider,
        model: finalModel,
        taskCategory,
        latencyMs,
        tokens: accumulatedText.length / 4,
        fallbackUsed,
        fallbackProvider,
      });

      this.logger.log(
        `[streamQuery][${correlationId}] Completed in ${latencyMs}ms | provider=${finalProvider} model=${finalModel} taskCategory=${taskCategory}`,
      );

      yield { type: 'done' };
    } catch (error: any) {
      this.logger.error(
        `[streamQuery][${correlationId}] Failed: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );

      await this.logEvent(correlationId, 'STREAM_QUERY_ERROR', {
        error: error instanceof Error ? error.message : String(error),
      });

      yield {
        type: 'error',
        error: `Streaming failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      };
    }
  }

  private async logEvent(
    correlationId: string,
    step: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    if (this.eventService) {
      try {
        await (this.eventService as any).logEvent({
          correlationId,
          step,
          data,
          timestamp: new Date(),
          service: 'KeyCortexReasoningService',
        });
      } catch (__nfErr) { logNonFatalError('key-cortex-query-pipeline.service', __nfErr);
        // Non-critical
      }
    }
  }

  // ── Autonomy helpers ──────────────────────────────────────

  /**
   * Evaluate a batch of parsed commands against the autonomy authority
   * (KF-EXEC-AUTH-FAIL-CLOSED-001, #155; V1-02 applies it to both
   * processQuery and streamQuery). A command is executable only when its
   * verdict is usable, allowed, needs no approval, is not tier 'manual', and
   * the command itself needs no approval.
   *
   * Fail closed: nothing parsed is executable until the whole batch has been
   * evaluated. An authority error, or an unusable verdict, may only narrow the
   * executable set, never widen it: the batch is atomic, so commands approved
   * before the failure are not kept either.
   *
   * `decisions` names, per command and in order, what the authority made of
   * it (V1-02 review repair): 'executable'; 'approval_required' (allowed, but
   * the verdict or the command needs approval); 'denied'; or, when the check
   * failed, 'failed_closed' for every command of the batch.
   */
  private async evaluateParsedCommandAutonomy<
    C extends {
      module: string;
      action: string;
      parameters?: Record<string, unknown>;
      requiresApproval?: boolean;
    },
  >(
    commands: C[],
    query: CortexQuery,
    session: CortexSession,
    flags: { integrationV2Enabled: boolean; genomeV3Enabled: boolean },
    correlationId: string,
    path: 'processQuery' | 'streamQuery',
  ): Promise<{
    executable: C[];
    decisions: Array<ParsedCommandDecision<C>>;
    results: Record<string, AutonomyVerdict | AutonomyCheck>;
    error: string | null;
  }> {
    return this.governanceDelegate.evaluateParsedCommandAutonomy(commands, query, session, flags, correlationId, path);
  }

  /**
   * W10-CORTEX-CHAT-SCOPE (review SEC-W9MRK-3; owner ruling D-57): why each of `commands` may not
   * run for the member the chat runs for, by the rule POST cortex/execute holds a direct command to
   * (cortexCommandRefusal: the action's own module write scope, the crm owner-only rule, a money
   * report's revenue:read, and deny by default for a module or an action the KEY capability registry
   * does not map or list). A parsed chat command, and a stream's detected action, run through the
   * same executor as a direct command (executeBatch); they ran after the autonomy authority alone, so
   * a member with revenue 'none' had finance.generate_pnl run and its P&L returned, and any member's
   * command ran whatever their module scopes.
   *
   * The member is read as CortexMemberAuthorityGuard reads it for that route (memberAuthority).
   * A requester with no membership in the business, who is no platform SUPER_ADMIN, has every
   * command refused (the guard refuses such a request: D-104, membership is the single rule). A read
   * that fails throws, so the caller fails the batch closed. No command, no read.
   */
  private async memberCommandRefusals<C extends { module: string; action: string }>(
    commands: C[],
    query: CortexQuery,
  ): Promise<Map<C, string>> {
    return this.governanceDelegate.memberCommandRefusals(commands, query);
  }

  /**
   * W10-CORTEX-CHAT-SCOPE review SEC-W10CCS-R1 (owner rulings D-71, D-57, D-73, D-104): the tool loop of
   * a chat turn (processQuery and its stream path), run on the model's tool calls the member may run.
   * KeyCortexToolLoopService runs each call through the registry (registry.execute), which reads no
   * membership, and a bridged flow tool dispatches with no principal (CORTEX_BRIDGE), so a STAFF member
   * with revenue 'none' had finance_profit_and_loss answer the P&L (D-57) and crm_list_contacts read the
   * whole contact book, both of which a plan refuses that member. Each call is now held to the rule the
   * plan queue holds a plan's member to before it dispatches a tool (memberToolCallRefusals).
   *
   * A refused call reaches neither the tool loop nor the model's follow-up; it is reported 'blocked'
   * with its refusal, and the refusal is said in the answer. The calls the member may run go through
   * the tool loop as before. No tool call, or none refused: the tool loop gets the turn's completion
   * unchanged.
   */
  private async memberToolLoop<T extends { toolCalls?: unknown }>(
    completion: T,
    query: CortexQuery,
    path: 'processQuery' | 'streamQuery',
    correlationId: string,
    runToolLoop: (completion: T) => Promise<{ content: string; actions: CortexActionResult[] } | undefined>,
  ): Promise<{ content: string; actions: CortexActionResult[] } | undefined> {
    return this.governanceDelegate.memberToolLoop(completion, query, path, correlationId, runToolLoop);
  }

  /**
   * W10-CORTEX-CHAT-SCOPE review SEC-W10CCS-R1 (D-71, D-57, D-73, D-104): why the member the chat runs for
   * may not run each of the tools `names` (keyed by tool name), by memberToolRunAuthority with no
   * principal, the rule the plan queue applies to a plan's member (and the Pro Auto monitor to the
   * owner): every module scope of the tool (D-71; a money report's revenue:read, D-57), the OWNER for an
   * owner-only tool and for a contact read no visibility clause bounds (a bridged flow tool runs with no
   * principal), the CRM sub-permission, D-46 for a platform SUPER_ADMIN who is no member, and deny by
   * default for a tool the authority map does not map (a dotted organ or legacy cortex tool, such as
   * cortex.execute_tool, which runs any tool by name): only the business owner runs one. The owner (an
   * OWNER membership, D-116/D-125) with no explicit scope map runs every tool but those refused to everyone
   * (W11A-SEAM-REPAIR: the KEY connector reads included). A call that names no tool, and every
   * call of a requester with no user, is refused (D-104: membership is the single rule; a user with no
   * membership is refused by the rule itself). A read that fails refuses every call (fail closed).
   */
  private async memberToolCallRefusals(names: string[], query: CortexQuery): Promise<Map<string, string>> {
    return this.governanceDelegate.memberToolCallRefusals(names, query);
  }

  /**
   * The turn's member authority (memberAuthority), read once per turn and shared by the command checks
   * and the reader projections (FU-GENOME-REVENUE-CLASSIFIER review: two reads per turn could disagree).
   * A failed read stays a rejection here: the command checks fail closed on it as before.
   */
  private turnAuthority(query: CortexQuery): Promise<CortexMemberAuthority | null> {
    return this.governanceDelegate.turnAuthority(query);
  }

  /**
   * FU-KEY-GENOME-READS-RESIDUAL round 7 (D-235; MINOR-1 of both reviews): the stream's opening thought. The projected
   * signals and recommendations are what is left of the business's newest and top-ranked rows, so their counts are told
   * only to a revenue reader (as before); anyone else is told no count.
   */
  private genomeStreamThought(
    genomeStage: string | undefined,
    genomeContext: Pick<GenomeEnrichedContext, 'signals' | 'recommendations'>,
    readsRevenue: boolean,
  ): string {
    return this.governanceDelegate.genomeStreamThought(genomeStage, genomeContext, readsRevenue);
  }

  /**
   * FU-KEY-CHAT-GENOME-MONEY-SIGHT (D-128, D-100): whether the turn's reader may read revenue, as
   * ModuleScopeGuard decides it (memberAuthority: a platform SUPER_ADMIN passes; else the member's
   * scopes). No user or no membership reads none (fails closed). Read once per turn.
   */
  private readsRevenue(query: CortexQuery): Promise<boolean> {
    let decided = READS_REVENUE.get(query);
    if (!decided) {
      decided = this.turnAuthority(query)
        .then((a) => !!a && (a.superAdmin || rankOf(a.scopes.revenue || 'none') >= LEVEL_RANK.read))
        .catch((err: unknown) => {
          this.logger.warn(
            `[readsRevenue] the reader's revenue level could not be read; the genome's finance rows are withheld: ${err instanceof Error ? err.message : String(err)}`,
          );
          return false;
        });
      READS_REVENUE.set(query, decided);
    }
    return decided;
  }

  /**
   * W10-CORTEX-CHAT-SCOPE: the member a chat turn acts for, as CortexMemberAuthorityGuard loads it
   * for POST cortex/execute: a platform SUPER_ADMIN (its User role) keeps the bypass, a member only
   * of the businesses it holds a membership in (D-46); anyone else is its membership's role and
   * scopes, the explicit scope map (a stored JSON array names no module) or else the role's defaults
   * (as ModuleScopeGuard computes them: memberScopeMap), or null when it holds no membership. The
   * chat routes run no such guard, so it is read here.
   */
  private async readRankedRecommendations(query: CortexQuery): Promise<GenomeRecommendation[]> {
    return rankedRecommendationsForReader(
      (limit) => this.genomeContextService.getRankedRecommendations(query.businessId, limit),
      await this.readsRevenue(query),
    );
  }

  private async memberAuthority(businessId: string, userId: string | undefined): Promise<CortexMemberAuthority | null> {
    return this.governanceDelegate.memberAuthority(businessId, userId);
  }

  /**
   * W10-CORTEX-CHAT-SCOPE (W9-KEY-CORTEX-AUDIT residual; review SEC-W9KCA-2, CR-W9KCA-4): the memory
   * fragments a chat turn renders into its system prompt (processQuery and its stream path), read by
   * the rule KeyCortexPromptContextService.buildMemoryContext applies to the same prompt. The episodic
   * stores (AiExecutionLog and CortexActionLog: what someone asked KEY to do, tool answers included)
   * are the requesting member's own (MemoryRetrievalOptions.userId); a requester who is no member of
   * the business reads none (fail closed); and no KEY tool call's record is taken from the
   * business-wide stores (isToolCallRecord: another member's tool answer and typed input). The
   * business-wide stores are otherwise not narrowed. Both calls read every member's episodes before.
   * W11-FLOW-PERCEPTION-SCOPE review (SEC-W11FPS-1/2): nor KEY's own record of a member's turn (what they
   * typed, KEY's answer to them), the legacy action route's action.<status>, or a ledger ACTION_* row under
   * any subject: isPersonalKeyRecord, the rule buildMemoryContext and the /ai flow chat's perception keep.
   *
   * Review SEC-W10CCS-R2: cognition memory (CognitionMemory) is a per-member store, read business-wide
   * by the retrieval service: processQuery writes one row on every turn (recordObservation: what the
   * member typed, verbatim, and KEY's whole answer to them, which can carry P&L figures another member
   * may not see under D-57). A cognition fragment is kept only when its row is the reader's own
   * (readersOwnCognitionMemory, shared with buildMemoryContext since W11-CORTEX-MEMORY-COGNITION); a
   * requester who is no member reads none.
   *
   * Review CR-W10CCS-1: by buildMemoryContext's whole rule, its headroom included: it asks for
   * CHAT_MEMORY_FRAGMENTS + CHAT_MEMORY_HEADROOM and keeps the first CHAT_MEMORY_FRAGMENTS of what it may
   * render, so an active business's recent tool-call records no longer leave the prompt with no memory.
   *
   * W1F-PERCEPTION-MODULE-SCOPE (review SEC-W11FPS-3; D-71/D-146, D-57): the whole rule is now the one helper
   * buildMemoryContext and the /ai flow chat's perception block call (readersOwnPromptMemory), which also keeps a
   * business-wide event only when the requester may read every module it names: a member whose expenses or revenue
   * scope is none no longer reads an owner's expense, a payment or an invoice total here. Its headroom bounds the
   * events that rule leaves out too (they come from the same two stores).
   */
  private async readerContextForQuery(
    query: CortexQuery,
    logTag: string,
  ): Promise<import('./memory-class-read-projection').MemoryReaderContext> {
    return this.governanceDelegate.readerContextForQuery(query, logTag);
  }

  private async chatMemoryFragments(query: CortexQuery): Promise<MemoryFragment[]> {
    return this.governanceDelegate.chatMemoryFragments(query);
  }

  /**
   * W10-CORTEX-CHAT-SCOPE: the member whose episodic memory a chat prompt may read, by
   * buildMemoryContext's own predicate (BusinessGuard's userCanAccessBusiness): the requester when
   * they own the business or hold a membership in it, else nobody. No requester, a requester who is
   * no member (a platform SUPER_ADMIN passes BusinessGuard without one), or a check that cannot be
   * made: nobody, so no episodic memory is read.
   */
  private async episodicMemoryReader(businessId: string, userId: string | undefined): Promise<string | null> {
    return this.governanceDelegate.episodicMemoryReader(businessId, userId);
  }

  /**
   * The STEP_5_CHECK_AUTONOMY evidence of one evaluation. streamQuery logs the
   * same record as STREAM_CHECK_AUTONOMY (V1-02 review repair, SEC-V102-2).
   */
  private autonomyEvidence(
    totalCommands: number,
    evaluation: {
      executable: unknown[];
      results: Record<string, AutonomyVerdict | AutonomyCheck>;
      error: string | null;
    },
  ): Record<string, unknown> {
    return this.governanceDelegate.autonomyEvidence(totalCommands, evaluation);
  }

  /**
   * Settle the commands the autonomy gate kept from the executor, without
   * executing any of them (V1-02 review repair, CR-V102-1 and SEC-V102-2):
   *
   *   - 'approval_required': the executor's own approval flow
   *     (executeWithApproval) records a pending proposal, as execute() does
   *     for an action that needs approval. Nothing runs until a human approves
   *     it. A request that cannot be created is a refusal, never an execution.
   *   - 'denied' and 'failed_closed': refused before execution.
   *
   * Each leaves one actor-attributed ai_execution_logs row through the
   * executor's logExecution, the row execute() writes for its own refusals and
   * approvals (R0-09e). A failed audit write is logged and never changes the
   * answer.
   */
  private async settleUnexecutedCommands(
    decisions: Array<ParsedCommandDecision<ConnectorCommand>>,
    correlationId: string,
    path: 'processQuery' | 'streamQuery',
  ): Promise<CortexActionResult[]> {
    return this.governanceDelegate.settleUnexecutedCommands(decisions, correlationId, path);
  }

  /**
   * A verdict is usable only when it is an object that states every field the
   * execution decision reads: a boolean `allowed`, a boolean `requiresApproval`
   * and a recognized `tier`. Anything else (nothing returned, a string, a
   * truthy non-boolean, an `allowed` with the approval semantics left out) is
   * not an answer from the authority and must not be read as one: an omitted
   * `requiresApproval` or `tier` is not a statement that no approval is needed.
   */
  private isUsableAutonomyVerdict(verdict: unknown): boolean {
    return this.governanceDelegate.isUsableAutonomyVerdict(verdict);
  }

  // ── Safety helpers ────────────────────────────────────────

  private async runSafetyCheck(
    text: string,
    businessId: string,
    correlationId: string,
  ): Promise<{
    blocked: boolean;
    withholdTools: boolean;
    unavailable: boolean;
    reason?: string;
    decision?: InputSafetyPolicyDecision;
  }> {
    return this.governanceDelegate.runSafetyCheck(text, businessId, correlationId);
  }

  private buildBlockedMessage(reason?: string): string {
    return this.governanceDelegate.buildBlockedMessage(reason);
  }

  private buildBlockedResponse(
    correlationId: string,
    reason?: string,
  ): CortexResponse {
    return this.governanceDelegate.buildBlockedResponse(correlationId, reason);
  }

  private detectGoalIntent(text: string): { title: string; description?: string } | null {
    return this.governanceDelegate.detectGoalIntent(text);
  }

  private buildGoalResponse(
    query: CortexQuery,
    session: CortexSession,
    goal: any,
    plan: any,
    correlationId: string,
    latencyMs: number,
  ): CortexResponse {
    return this.governanceDelegate.buildGoalResponse(query, session, goal, plan, correlationId, latencyMs);
  }

  private formatMemoryContextBlock(fragments: MemoryFragment[]): string {
    return this.governanceDelegate.formatMemoryContextBlock(fragments);
  }

  private calculateConfidence(
    content: string,
    context: CortexContextSnapshot,
  ): number {
    return this.governanceDelegate.calculateConfidence(content, context);
  }

  private getCalmModeDetailLevel(
    session: { preferredDetail?: string; persona?: string },
  ): string {
    return this.governanceDelegate.getCalmModeDetailLevel(session);
  }

  private generateCorrelationId(): string {
    return this.governanceDelegate.generateCorrelationId();
  }
}
