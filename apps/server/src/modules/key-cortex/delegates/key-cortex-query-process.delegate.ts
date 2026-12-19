import { logNonFatalError } from '../../../core/observability/non-fatal-error';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { GatewayToolDefinition } from '../../ai/model-gateway.service';
import { AiUsageService } from '../../ai/ai-usage.service';
import { resolveKeyToolSight } from '../../ai/key-tool-sight';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { CortexQuery, CortexResponse, CortexMessage, CortexSession, CortexContextSnapshot, CortexProvider, CortexActionResult, CortexPersona } from '../key-cortex.types';
import { KeyCortexPersonalityService } from '../key-cortex-personality.service';
import { KeyCortexContextService, snapshotForViewer } from '../key-cortex-context.service';
import { v2ContextForReader } from '../genome-read-projections';
import { KeyCortexActionsService } from '../key-cortex-actions.service';
import { AdaptiveRouterService, RouteDecision } from '../adaptive-router.service';
import { KeyCortexToolRegistryService } from '../key-cortex-tool-registry.service';
import { KeyCortexLifecycleService } from '../key-cortex-lifecycle.service';
import { KeyCortexConnectorService } from '../key-cortex-connector.service';
import { KeyCortexCommandService } from '../key-cortex-command.service';
import { KeyCortexExecutorService } from '../key-cortex-executor.service';
import type { ConnectorCommand } from '../key-cortex-connector.types';
import { mapCortexBatchResult, unverifiedCortexBatchAction } from '../key-cortex-batch-result.mapper';
import { KeyCortexContextV2Service } from '../key-cortex-context-v2.service';
import { KeyCortexGenomeBridgeService, AutonomyCheck } from '../key-cortex-genome-bridge.service';
import { KeyCortexPlannerService } from '../key-cortex-planner.service';
import type { AutonomyVerdict } from '../../key-autonomy/autonomy-orchestrator.types';
import { KeyCortexMemoryRetrievalService } from '../key-cortex-memory-retrieval.service';
import { KeyProactiveEngineService } from '../key-proactive-engine.service';
import { TrustExplanationService } from '../trust-explanation.service';
import { KeyCortexLearningService } from '../key-cortex-learning.service';
import { loadLearnedPreferencesBlock } from '../learned-preferences-prompt';
import { KeyCortexSessionService } from '../key-cortex-session.service';
import { KeyCortexPromptContextService } from '../key-cortex-prompt-context.service';
import { genomeContextForReader, genomeSuggestionsForReader } from '../genome-context-for-reader';
import { KeyCortexToolLoopService } from '../key-cortex-tool-loop.service';
import { KeyCortexActionDetectionService } from '../key-cortex-action-detection.service';
import { KeyCortexStructuredOutputService } from '../key-cortex-structured-output.service';
import { KeyCortexExpertiseLensService } from '../key-cortex-expertise-lens.service';
import { KeyCortexMoodDetectionService } from '../key-cortex-mood-detection.service';
import { KeyCortexSuggestionService } from '../key-cortex-suggestion.service';
import { KeyCortexGenomeContextService } from '../key-cortex-genome-context.service';
import { KeyCortexSystemPromptService } from '../key-cortex-system-prompt.service';
import { KeyCortexQualityService } from '../key-cortex-quality.service';
import { type InputSafetyPolicyDecision } from '../key-cortex-input-safety-policy';
import { GenomeEnrichedContext, GenomeRecommendation, Suggestion } from '../key-cortex-reasoning.types';
import type { MemoryFragment } from '../unified-memory.types';
import { type ParsedCommandDecision } from '../key-cortex-query-pipeline.service';

export interface KeyCortexQueryProcessHost {
  generateCorrelationId(): string;
  readonly logger: Logger;
  logEvent(correlationId: string, step: string, data: Record<string, unknown>): Promise<void>;
  runSafetyCheck(text: string, businessId: string, correlationId: string): Promise<{
    blocked: boolean;
    withholdTools: boolean;
    unavailable: boolean;
    reason?: string;
    decision?: InputSafetyPolicyDecision;
  }>;
  buildBlockedResponse(correlationId: string, reason?: string): CortexResponse;
  readonly sessionService: KeyCortexSessionService;
  detectGoalIntent(text: string): { title: string; description?: string } | null;
  readonly planner?: KeyCortexPlannerService;
  buildGoalResponse(query: CortexQuery, session: CortexSession, goal: any, plan: any, correlationId: string, latencyMs: number): CortexResponse;
  readonly lifecycle?: KeyCortexLifecycleService;
  readonly adaptiveRouter?: AdaptiveRouterService;
  readonly structuredOutputService: KeyCortexStructuredOutputService;
  readonly genomeBridgeService?: KeyCortexGenomeBridgeService;
  readonly genomeContextService: KeyCortexGenomeContextService;
  readsRevenue(query: CortexQuery): Promise<boolean>;
  readonly memoryRetrieval?: KeyCortexMemoryRetrievalService;
  chatMemoryFragments(query: CortexQuery): Promise<MemoryFragment[]>;
  readonly contextV2Service?: KeyCortexContextV2Service;
  readerContextForQuery(query: CortexQuery, logTag: string): Promise<import('../memory-class-read-projection').MemoryReaderContext>;
  readonly contextService: KeyCortexContextService;
  readonly systemPromptService: KeyCortexSystemPromptService;
  readonly commandService?: KeyCortexCommandService;
  readonly connectorService?: KeyCortexConnectorService;
  evaluateParsedCommandAutonomy<C extends {
      module: string;
      action: string;
      parameters?: Record<string, unknown>;
      requiresApproval?: boolean;
    }>(commands: C[], query: CortexQuery, session: CortexSession, flags: { integrationV2Enabled: boolean; genomeV3Enabled: boolean }, correlationId: string, path: 'processQuery' | 'streamQuery'): Promise<{
    executable: C[];
    decisions: Array<ParsedCommandDecision<C>>;
    results: Record<string, AutonomyVerdict | AutonomyCheck>;
    error: string | null;
  }>;
  autonomyEvidence(totalCommands: number, evaluation: {
      executable: unknown[];
      results: Record<string, AutonomyVerdict | AutonomyCheck>;
      error: string | null;
    }): Record<string, unknown>;
  readRankedRecommendations(query: CortexQuery): Promise<GenomeRecommendation[]>;
  readonly personalityService: KeyCortexPersonalityService;
  readonly prisma: PrismaService;
  getCalmModeDetailLevel(session: { preferredDetail?: string; persona?: string }): string;
  readonly expertiseLens?: KeyCortexExpertiseLensService;
  formatMemoryContextBlock(fragments: MemoryFragment[]): string;
  readonly promptContextService: KeyCortexPromptContextService;
  readonly aiUsage: AiUsageService;
  MAX_CONTEXT_TOKENS: number;
  readonly toolRegistry?: KeyCortexToolRegistryService;
  readonly actionsService: KeyCortexActionsService;
  memberToolLoop<T extends { toolCalls?: unknown }>(completion: T, query: CortexQuery, path: 'processQuery' | 'streamQuery', correlationId: string, runToolLoop: (completion: T) => Promise<{ content: string; actions: CortexActionResult[] } | undefined>): Promise<{ content: string; actions: CortexActionResult[] } | undefined>;
  readonly toolLoopService: KeyCortexToolLoopService;
  readonly qualityService?: KeyCortexQualityService;
  readonly moodDetectionService: KeyCortexMoodDetectionService;
  calculateConfidence(content: string, context: CortexContextSnapshot): number;
  readonly learningService?: KeyCortexLearningService;
  readonly executorService?: KeyCortexExecutorService;
  readonly actionDetectionService: KeyCortexActionDetectionService;
  settleUnexecutedCommands(decisions: Array<ParsedCommandDecision<ConnectorCommand>>, correlationId: string, path: 'processQuery' | 'streamQuery'): Promise<CortexActionResult[]>;
  readonly suggestionService: KeyCortexSuggestionService;
  readonly proactive?: KeyProactiveEngineService;
  readonly trustExplanation?: TrustExplanationService;
}

export class KeyCortexQueryProcessDelegate {
  constructor(private readonly host: KeyCortexQueryProcessHost) {}

  async processQuery(
    query: CortexQuery,
    flags: { integrationV2Enabled: boolean; genomeV3Enabled: boolean },
  ): Promise<CortexResponse> {
    const startTime = Date.now();
    const correlationId = this.host.generateCorrelationId();

    this.host.logger.log(
      `[processQuery][${correlationId}] business=${query.businessId} user=${query.userId} persona=${query.persona ?? 'default'} v2=${flags.integrationV2Enabled} v3=${flags.genomeV3Enabled}`,
    );

    await this.host.logEvent(correlationId, 'STEP_1_RECEIVE_QUERY', {
      businessId: query.businessId,
      userId: query.userId,
      queryText: query.text.substring(0, 200),
      v2Enabled: flags.integrationV2Enabled,
      v3Enabled: flags.genomeV3Enabled,
    });

    const safetyCheck = await this.host.runSafetyCheck(query.text, query.businessId, correlationId);
    if (safetyCheck.blocked) {
      return this.host.buildBlockedResponse(correlationId, safetyCheck.reason);
    }
    const toolsWithheld = safetyCheck.withholdTools;

    try {
      const session = await this.host.sessionService.getOrCreateSession(query);

      // Phase 3: detect goal-oriented intents and delegate to the planner
      const goalIntent = this.host.detectGoalIntent(query.text);
      if (!toolsWithheld && goalIntent && this.host.planner) {
        try {
          const goal = await this.host.planner.createGoal(query.businessId, {
            title: goalIntent.title,
            description: goalIntent.description,
            priority: 1,
          });
          const plan = await this.host.planner.createPlanFromGoal(goal.businessId, goal.id, query.userId);
          if (!plan) {
            throw new Error('Planner returned no plan');
          }
          await this.host.planner.executePlan(plan.id, { traceId: correlationId });

          await this.host.sessionService.saveMessage(session.id, {
            role: 'system',
            content: `Created goal "${goal.title}" and executed a ${plan.steps.length}-step plan.`,
            timestamp: new Date(),
          });

          return this.host.buildGoalResponse(
            query,
            session,
            goal,
            plan,
            correlationId,
            Date.now() - startTime,
          );
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Goal delegation failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      let turnIdentity:
        | {
            correlationId: string;
            sessionId: string;
            commandId: string;
            businessId: string;
            userId?: string | null;
          }
        | undefined;
      if (this.host.lifecycle) {
        try {
          const { identity } = await this.host.lifecycle.startTurn({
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
          this.host.logger.warn(
            `[processQuery][${correlationId}] Lifecycle startTurn failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      const routeDecision: RouteDecision = this.host.adaptiveRouter
        ? await this.host.adaptiveRouter.route(query, session, session.messages.slice(-10))
        : {
            taskCategory: this.host.structuredOutputService.classifyTaskCategory(query),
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

      await this.host.logEvent(correlationId, 'STEP_1B_ADAPTIVE_ROUTE', {
        taskCategory: routeDecision.taskCategory,
        layers: routeDecision.layers,
        promptVariant: routeDecision.promptVariant,
        includeGenomeContext: routeDecision.includeGenomeContext,
        includeActions: routeDecision.includeActions,
      });

      let genomeContext: GenomeEnrichedContext | null = null;
      if (
        routeDecision.includeGenomeContext &&
        flags.genomeV3Enabled &&
        this.host.genomeBridgeService
      ) {
        try {
          // FU-KEY-CHAT-GENOME-MONEY-SIGHT (D-128, D-100): the genome as this reader may see it.
          const [loadedGenome, readsRevenue] = await Promise.all([
            this.host.genomeContextService.getGenomeEnrichedContext(query.businessId),
            this.host.readsRevenue(query),
          ]);
          genomeContext = genomeContextForReader(loadedGenome, readsRevenue);
          this.host.logger.log(
            `[processQuery][${correlationId}] Genome context loaded: ${genomeContext.recommendations.length} recommendations, ${genomeContext.signals.length} signals`,
          );
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Genome context failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      await this.host.logEvent(correlationId, 'STEP_2_GENOME_INTELLIGENCE', {
        genomeAvailable: !!genomeContext,
        dnaScores: genomeContext?.dnaScores ?? null,
        recommendationCount: genomeContext?.recommendations.length ?? 0,
        signalCount: genomeContext?.signals.length ?? 0,
      });

      let memoryFragments: MemoryFragment[] = [];
      if (routeDecision.includeMemoryContext && this.host.memoryRetrieval) {
        try {
          memoryFragments = await this.host.chatMemoryFragments(query);
          this.host.logger.log(
            `[processQuery][${correlationId}] Loaded ${memoryFragments.length} memory fragment(s)`,
          );
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Memory retrieval failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      await this.host.logEvent(correlationId, 'STEP_2B_MEMORY_CONTEXT', {
        memoryFragments: memoryFragments.length,
      });

      let contextSnapshot: CortexContextSnapshot;
      let v2Context: any;

      if (flags.integrationV2Enabled && this.host.contextV2Service) {
        try {
          const v2ReaderCtx = await this.host.readerContextForQuery(query, 'v2Context');
          v2Context = await this.host.contextV2Service.getFullContext(query.businessId, v2ReaderCtx);
          contextSnapshot =
            await this.host.contextService.buildContextSnapshot(query.businessId);
          this.host.systemPromptService.enrichSnapshotFromV2(contextSnapshot, v2Context);
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] V2 context failed, falling back: ${err instanceof Error ? err.message : String(err)}`,
          );
          contextSnapshot =
            await this.host.contextService.buildContextSnapshot(query.businessId);
        }
      } else {
        contextSnapshot =
          await this.host.contextService.buildContextSnapshot(query.businessId);
      }

      if (genomeContext) {
        this.host.systemPromptService.enrichSnapshotFromGenome(
          contextSnapshot,
          genomeContext,
        );
      }
      // FU-GENOME-REVENUE-CLASSIFIER (review BLOCKING-1 / MAJOR-1; D-233, KC-SEC-3): every prompt this turn
      // builds (V3, V2, the personality's business context block, formatContextForPrompt) and the answer's
      // contextUsed read the snapshot as this reader may see it: no revenue figure, pending-invoice count or
      // finance or sales DNA score for a reader without revenue read.
      const canReadRevenue = await this.host.readsRevenue(query);
      contextSnapshot = snapshotForViewer(contextSnapshot, canReadRevenue);
      if (v2Context) {
        v2Context = v2ContextForReader(v2Context, canReadRevenue);
      }

      await this.host.logEvent(correlationId, 'STEP_3_FULL_CONTEXT', {
        v2Available: !!v2Context,
        genomeStage: contextSnapshot.genomeStage,
        executiveReadiness: contextSnapshot.executiveReadiness,
      });

      let parsedCommands: Array<{
        module: string;
        action: string;
        parameters: Record<string, unknown>;
        requiresApproval: boolean;
        naturalLanguage: string;
      }> = [];

      if (
        !toolsWithheld &&
        routeDecision.includeActions &&
        flags.integrationV2Enabled &&
        this.host.commandService &&
        query.enableActions
      ) {
        try {
          const capabilities = this.host.connectorService!.getAllCapabilities();
          const parsedIntents = await (this.host.commandService as any).parseIntent(
            query.text,
            {
              businessId: query.businessId,
              userId: query.userId,
              businessName: contextSnapshot.businessId,
              currentPage: 'cortex_chat',
              recentActions: [],
            },
          );
          parsedCommands = parsedIntents.map((intent: any) => ({
            module: intent.module,
            action: intent.action,
            parameters: intent.parameters,
            requiresApproval: intent.requiresApproval,
            naturalLanguage: intent.naturalLanguage,
          }));
          this.host.logger.log(
            `[processQuery][${correlationId}] Parsed ${parsedCommands.length} command(s) from user input`,
          );
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Command parsing failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      await this.host.logEvent(correlationId, 'STEP_4_PARSE_INTENT', {
        commandsParsed: parsedCommands.length,
        commands: parsedCommands.map((c: any) => ({
          module: c.module,
          action: c.action,
        })),
      });

      // KF-EXEC-AUTH-FAIL-CLOSED-001 (#155), V1-02: fails closed. The same
      // evaluation gates the stream path (streamQuery) before executeBatch.
      const parsedAutonomy = await this.host.evaluateParsedCommandAutonomy(
        parsedCommands,
        query,
        session,
        flags,
        correlationId,
        'processQuery',
      );
      const {
        executable: autonomyCheckedCommands,
        error: autonomyCheckError,
      } = parsedAutonomy;

      await this.host.logEvent(
        correlationId,
        'STEP_5_CHECK_AUTONOMY',
        this.host.autonomyEvidence(parsedCommands.length, parsedAutonomy),
      );

      let rankedRecommendations: GenomeRecommendation[] = [];
      if (flags.genomeV3Enabled && this.host.genomeBridgeService) {
        try {
          // Read with headroom for a reader without revenue read (D-235 round 4, security MINOR-1).
          rankedRecommendations = await this.host.readRankedRecommendations(query);
          this.host.logger.log(
            `[processQuery][${correlationId}] Got ${rankedRecommendations.length} ranked genome recommendations`,
          );
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Ranked recommendations failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      await this.host.logEvent(correlationId, 'STEP_6_RANKED_RECOMMENDATIONS', {
        recommendationCount: rankedRecommendations.length,
        topCategories: rankedRecommendations.slice(0, 3).map((r: any) => r.category),
      });

      let detectedPersona: CortexPersona | undefined;
      if (!query.persona) {
        try {
          detectedPersona =
            (await this.host.personalityService.classifyPersona(
              query.text,
              query.businessId,
            )) ?? undefined;
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Persona classification failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      const persona: CortexPersona =
        query.persona ?? detectedPersona ?? session.persona ?? 'jarvis';
      const personalityConfig =
        this.host.personalityService.getPersonalityConfig(persona);

      let toneInfo: { tone: string; temperatureAdjustment: number } = {
        tone: '',
        temperatureAdjustment: 0,
      };
      try {
        toneInfo = await this.host.personalityService.selectTone(
          query.text,
          persona,
          query.mood,
        );
      } catch (err: any) {
        this.host.logger.warn(
          `[processQuery][${correlationId}] Tone selection failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }

      let systemPrompt: string;
      if (flags.genomeV3Enabled && genomeContext) {
        systemPrompt = this.host.systemPromptService.buildV3SystemPrompt(
          persona,
          contextSnapshot,
          v2Context,
          genomeContext,
          rankedRecommendations,
          autonomyCheckedCommands.length > 0,
        );
      } else if (flags.integrationV2Enabled) {
        systemPrompt = this.host.systemPromptService.buildV2SystemPrompt(
          persona,
          contextSnapshot,
          v2Context,
          autonomyCheckedCommands.length > 0,
        );
      } else {
        systemPrompt = this.host.personalityService.buildSystemPrompt(
          persona,
          contextSnapshot,
        );
      }

      try {
        const valueBlock = await this.host.personalityService.buildValueBlock(
          query.businessId,
        );
        if (valueBlock) {
          systemPrompt += `\n\n${valueBlock}`;
        }
      } catch (__nfErr) { logNonFatalError('key-cortex-query-pipeline.service', __nfErr);
        // Non-blocking
      }

      const learnedPrefsBlock = await loadLearnedPreferencesBlock(
        this.host.prisma?.client,
        query.businessId,
      );
      if (learnedPrefsBlock) {
        systemPrompt += `\n\n${learnedPrefsBlock}`;
      }

      const detailLevel = this.host.getCalmModeDetailLevel(session);
      systemPrompt += `\nRespond with ${detailLevel} level of detail.`;

      systemPrompt += `\nUse a ${routeDecision.promptVariant} reasoning style.`;
      if (routeDecision.promptTemplate) {
        systemPrompt += `\n${routeDecision.promptTemplate}`;
      }
      if (toneInfo.tone) {
        systemPrompt += `\nAdopt a ${toneInfo.tone} tone.`;
      }

      // Expertise lens: the professional discipline this task calls for, and the
      // shape the answer should take. Framing only — it confers no access — and a
      // failure here must never block the response.
      let lensLabel: string | undefined;
      try {
        if (this.host.expertiseLens) {
          const selection = await this.host.expertiseLens.select(
            query.text,
            query.businessId,
          );
          systemPrompt += `\n\n${this.host.expertiseLens.buildPromptFraming(selection)}`;
          lensLabel = selection.lens.label;
        }
      } catch (err) {
        this.host.logger.debug(
          `[processQuery][${correlationId}] Expertise lens skipped: ${(err as Error).message}`,
        );
      }

      if (memoryFragments.length > 0) {
        systemPrompt += `\n\n${this.host.formatMemoryContextBlock(memoryFragments)}`;
      }

      await this.host.logEvent(correlationId, 'STEP_7_BUILD_PROMPT', {
        promptLength: systemPrompt.length,
        genomeEnriched: flags.genomeV3Enabled && !!genomeContext,
        expertiseLens: lensLabel,
        detailLevel,
      });

      const taskCategory = routeDecision.taskCategory;
      const structuredInstructions =
        this.host.structuredOutputService.buildStructuredOutputInstructions();
      const enrichedSystemPrompt = systemPrompt.includes('=== RESPONSE FORMAT ===')
        ? systemPrompt
        : `${systemPrompt}\n\n${structuredInstructions}`;

      // W11-CORTEX-MEMORY-COGNITION review SEC-W11MC-1 (D-130): read for the requester, as chatMemoryFragments is.
      const memoryContext = await this.host.promptContextService.buildMemoryContext(
        query.businessId,
        session,
        query.userId,
      );
      const messages = this.host.promptContextService.buildMessages(
        query,
        contextSnapshot,
        enrichedSystemPrompt,
        session,
        memoryContext,
      );

      const baseTemperature =
        routeDecision.temperatureOverride ?? personalityConfig.temperature;
      const effectiveTemperature = Math.max(
        0,
        Math.min(2, baseTemperature + toneInfo.temperatureAdjustment),
      );

      const completionResult = await this.host.aiUsage.trackAndComplete(
        query.businessId,
        query.userId,
        'flow_chat',
        {
          taskCategory,
          messages,
          temperature: effectiveTemperature,
          maxTokens: routeDecision.maxTokensOverride ?? this.host.MAX_CONTEXT_TOKENS,
          tools: !toolsWithheld && routeDecision.includeActions
            ? (this.host.toolRegistry?.buildGatewayDefinitions(undefined, await resolveKeyToolSight(this.host.prisma, query.businessId)) ??
               ((await this.host.actionsService.buildToolDefinitions(
                 query.businessId,
               )) as unknown as GatewayToolDefinition[]))
            : undefined,
          responseFormat: { type: 'text' },
        },
      );

      // W10-CORTEX-CHAT-SCOPE review SEC-W10CCS-R1 (D-71, D-57): the model's tool calls run only as far
      // as the member may run them (memberToolLoop).
      const toolLoopResult = toolsWithheld
        ? undefined
        : await this.host.memberToolLoop(completionResult, query, 'processQuery', correlationId, (screened) =>
            this.host.toolLoopService.handleToolCalls(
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
              this.host.MAX_CONTEXT_TOKENS,
            ),
          );

      const latencyMs = Date.now() - startTime;
      const provider = completionResult.provider as CortexProvider;
      const model = completionResult.model;

      const structured = this.host.structuredOutputService.parseStructuredResponse(
        completionResult.content ?? '',
      );
      const parseState = structured.state ?? 'unstructured';
      const statedConfidence =
        typeof structured.confidence === 'number' &&
        Number.isFinite(structured.confidence)
          ? Math.max(0, Math.min(1, structured.confidence / 100))
          : null;

      const finalContent =
        toolLoopResult?.content ??
        structured.recommendation ??
        completionResult.content ??
        '';

      if (this.host.qualityService) {
        try {
          const quality = await this.host.qualityService.checkQuality({
            text: finalContent,
            taskCategory,
          });
          if (!quality.acceptable) {
            this.host.logger.warn(
              `[processQuery][${correlationId}] Quality issues detected: ${quality.issues.join(', ')}`,
            );
          }
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Quality check failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      const assistantMessage: CortexMessage = {
        id: this.host.sessionService.generateId(),
        role: 'assistant',
        content: finalContent,
        timestamp: new Date(),
        metadata: {
          provider,
          model,
          tokensUsed: completionResult.usage?.totalTokens ?? 0,
          cost: completionResult.usage?.estimatedCost ?? 0,
          latencyMs,
          mood: query.mood ?? this.host.moodDetectionService.detectMood(query.text),
          correlationId,
          genomeEnriched: flags.genomeV3Enabled && !!genomeContext,
          role: structured.role,
          parseState,
          ...(statedConfidence !== null
            ? { confidence: statedConfidence }
            : {}),
          taskCategory,
          fallbackUsed: completionResult.fallbackUsed,
          fallbackProvider: completionResult.fallbackProvider,
        } as any,
      };

      const resolvedConfidence =
        statedConfidence !== null
          ? statedConfidence
          : this.host.calculateConfidence(assistantMessage.content, contextSnapshot);
      const confidenceSource: 'stated' | 'estimated' =
        statedConfidence !== null ? 'stated' : 'estimated';

      await this.host.logEvent(correlationId, 'STEP_8_AI_REASONING', {
        provider,
        model,
        taskCategory,
        tokensUsed: completionResult.usage?.totalTokens ?? 0,
        latencyMs,
        fallbackUsed: completionResult.fallbackUsed,
        fallbackProvider: completionResult.fallbackProvider,
      });

      await this.host.sessionService.updateSessionCognitionMetadata(session.id, {
        detectedRole: structured.role,
        detectedFunction: taskCategory,
        layersUsed: routeDecision.layers,
        llmCallsMade: 1,
        responseTimeMs: latencyMs,
      });

      await this.host.sessionService.updateRunningSummary(
        session.id,
        query.text,
        assistantMessage.content,
      );

      if (this.host.learningService) {
        try {
          await this.host.learningService.recordObservation({
            sessionId: session.id,
            businessId: query.businessId,
            userId: query.userId,
            roleId: session.detectedRole,
            functionId: session.detectedFunction,
            query: query.text,
            recommendation: assistantMessage.content,
            confidence: resolvedConfidence,
            confidenceSource,
            metadata: {
              correlationId,
              taskCategory,
              provider,
              model,
              parseState,
            },
          });
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery] Learning observation failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      const structuredResponseFields = {
        role: structured.role,
        analysis: structured.analysis,
        hiddenSignals: structured.hiddenSignals,
        risks: structured.risks,
        successMetrics: structured.successMetrics,
        nextStep: structured.nextStep,
        frameworks: structured.frameworks,
      };

      let executedActions: CortexActionResult[] = toolLoopResult?.actions ?? [];

      if (query.enableActions && executedActions.length === 0) {
        const toParsedConnectorCommand = (
          cmd: (typeof parsedCommands)[number],
        ): ConnectorCommand =>
          this.host.commandService!.toConnectorCommand(
            {
              intent: cmd.action,
              confidence: 0.95,
              module: cmd.module as any,
              action: cmd.action,
              parameters: cmd.parameters,
              requiresApproval: cmd.requiresApproval,
              naturalLanguage: cmd.naturalLanguage,
            },
            query.businessId,
            query.userId,
          );

        if (
          flags.integrationV2Enabled &&
          this.host.executorService &&
          autonomyCheckedCommands.length > 0
        ) {
          try {
            const connectorCommands = autonomyCheckedCommands.map(
              toParsedConnectorCommand,
            );

            // BatchResult is an object with nested ExecutionRecord results.
            // Never run legacy actions after the v2 executor may have written.
            const batch = await this.host.executorService.executeBatch(
              connectorCommands,
              { sourceInfo: { businessId: query.businessId, userId: query.userId } },
            );
            executedActions = mapCortexBatchResult(batch);
            if (batch.stoppedEarly) {
              this.host.logger.warn(`[processQuery][${correlationId}] v2 batch stopped early; trailing commands were not attempted`);
            }

            assistantMessage.metadata!.actionsTriggered = executedActions;
            this.host.logger.log(
              `[processQuery][${correlationId}] v2 executed ${executedActions.length} command(s)`,
            );
          } catch (err: any) {
            this.host.logger.error(
              `[processQuery][${correlationId}] v2 execution failed: ${err instanceof Error ? err.message : String(err)}`,
            );
            // Result-shaping failures occur after possible effects. Do not
            // retry through another executor without inspecting the audit.
            executedActions = [unverifiedCortexBatchAction()];
            assistantMessage.metadata!.actionsTriggered = executedActions;
          }
        } else if (parsedCommands.length === 0 && autonomyCheckError === null) {
          // V1-02 review repair (SEC-V102-1): the legacy route (actions the
          // completion names, through actionsService.executeActions and its
          // own, weaker gate) is taken only when no parsed command was put to
          // the authority. Once one was, whatever the authority decided
          // (approved, denied, approval required, or failed closed) is final
          // for this turn and nothing else executes.
          const detectedActions = !toolsWithheld && query.enableActions
            ? this.host.actionDetectionService.detectActions(completionResult.content ?? '')
            : [];

          if (!toolsWithheld && detectedActions.length > 0 && query.enableActions) {
            executedActions = await this.host.actionsService.executeActions(
              detectedActions,
              session as any,
            );
            assistantMessage.metadata!.actionsTriggered = executedActions;
          }
        }

        // V1-02 review repair (CR-V102-1, SEC-V102-2): every parsed command the
        // gate kept from the executor is settled without executing it. An
        // approval request is reported with the response; a refusal is
        // audited and recorded by STEP_5, and is not reported as an action
        // because no proposal for it was ever shown to the client.
        if (flags.integrationV2Enabled && this.host.executorService) {
          const pendingApprovals = (
            await this.host.settleUnexecutedCommands(
              parsedAutonomy.decisions
                .filter((decision) => decision.disposition !== 'executable')
                .map((decision) => ({
                  ...decision,
                  command: toParsedConnectorCommand(decision.command),
                })),
              correlationId,
              'processQuery',
            )
          ).filter((action) => action.status === 'pending_approval');
          if (pendingApprovals.length > 0) {
            executedActions = [...executedActions, ...pendingApprovals];
            assistantMessage.metadata!.actionsTriggered = executedActions;
          }
        }
      }

      await this.host.logEvent(correlationId, 'STEP_9_EXECUTE_ACTIONS', {
        actionsExecuted: executedActions.length,
        actionResults: executedActions.map((a: any) => ({
          actionType: a.actionType,
          status: a.status,
        })),
      });

      if (flags.genomeV3Enabled && this.host.genomeBridgeService) {
        try {
          for (const action of executedActions) {
            await (this.host.genomeBridgeService as any).reportActionOutcome(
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

          const successfulActions = executedActions.filter(
            (a: any) => a.status === 'success',
          );
          for (const action of successfulActions) {
            await (this.host.genomeBridgeService as any).createEvidence(
              query.businessId,
              {
                type: 'action_outcome',
                description: `KEY executed ${action.actionType}: ${action.description}`,
                source: 'key_cortex',
                metadata: {
                  correlationId,
                  actionType: action.actionType,
                  result: action.result,
                },
              },
            );
          }

          this.host.logger.log(
            `[processQuery][${correlationId}] Reported ${executedActions.length} action outcomes to genome`,
          );
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Genome outcome reporting failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      await this.host.logEvent(correlationId, 'STEP_10_REPORT_OUTCOMES', {
        outcomesReported: executedActions.length,
        genomeEnabled: flags.genomeV3Enabled,
      });

      const suggestions = await this.host.suggestionService.generateSuggestions(
        query.businessId,
        assistantMessage.content,
        v2Context,
        flags.integrationV2Enabled,
        contextSnapshot,
      );

      let proactiveSuggestions: Suggestion[] = [];
      if (flags.genomeV3Enabled && genomeContext) {
        try {
          const shouldProactive =
            await this.host.genomeContextService.shouldSuggestProactiveAction(
              query.businessId,
              await this.host.readsRevenue(query),
            );
          if (shouldProactive) {
            proactiveSuggestions = genomeSuggestionsForReader(
              await this.host.genomeContextService.getProactiveSuggestions(
                query.businessId,
                flags.integrationV2Enabled,
                await this.host.readsRevenue(query),
              ),
              await this.host.readsRevenue(query),
            );
            this.host.logger.log(
              `[processQuery][${correlationId}] Generated ${proactiveSuggestions.length} proactive suggestions`,
            );
          }
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Proactive suggestions failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      await this.host.logEvent(correlationId, 'STEP_11_GENERATE_RESPONSE', {
        suggestionsCount: suggestions.length,
        proactiveSuggestionsCount: proactiveSuggestions.length,
      });

      await this.host.sessionService.saveMessage(session.id, {
        role: 'user',
        content: query.text,
        timestamp: new Date(),
      });
      await this.host.sessionService.saveMessage(session.id, assistantMessage);

      await this.host.logEvent(correlationId, 'STEP_12_LOG_COMPLETE', {
        sessionId: session.id,
        totalLatencyMs: Date.now() - startTime,
        messageId: assistantMessage.id,
      });

      if (this.host.proactive) {
        try {
          const proactiveCheck = await (this.host.proactive as any).shouldAct(
            session.businessId,
          );
          if (proactiveCheck.shouldAct) {
            proactiveSuggestions = proactiveCheck.suggestions;
            this.host.logger.log(
              `[processQuery][${correlationId}] Proactive actions triggered: ${proactiveSuggestions.length} suggestion(s)`,
            );
          }
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Proactive check failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      let explanation: any;
      if (this.host.trustExplanation && executedActions.length > 0) {
        try {
          const firstAction = executedActions[0];
          explanation = await (this.host.trustExplanation as any).explain(
            firstAction.actionType,
            firstAction.result ?? {},
            contextSnapshot,
            null,
            firstAction.status === 'success',
            firstAction.requiresApproval ?? false,
          );
          this.host.logger.log(
            `[processQuery][${correlationId}] Trust explanation generated for ${firstAction.actionType}`,
          );
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery][${correlationId}] Trust explanation failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      await this.host.logEvent(correlationId, 'STEP_13_14_COMPLETION_LAYER', {
        proactiveSuggestions: proactiveSuggestions.length,
        hasExplanation: !!explanation,
      });

      let calibratedConfidence = resolvedConfidence;
      let knowledgeGap: string | undefined;
      if (this.host.learningService) {
        try {
          const calibration = await this.host.learningService.calibrateConfidence(
            calibratedConfidence,
            query.businessId,
            {
              roleId: session.detectedRole,
              functionId: session.detectedFunction,
            },
          );
          calibratedConfidence = calibration.calibrated;
          knowledgeGap = calibration.knowledgeGap;
        } catch (err: any) {
          this.host.logger.warn(
            `[processQuery] Confidence calibration failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      this.host.logger.log(
        `[processQuery][${correlationId}] Completed in ${latencyMs}ms | provider=${provider} model=${model} tokens=${assistantMessage.metadata?.tokensUsed} commands=${parsedCommands.length} autonomyApproved=${autonomyCheckedCommands.length} executed=${executedActions.length} genome=${flags.genomeV3Enabled && !!genomeContext}`,
      );

      return {
        message: assistantMessage,
        actions: executedActions,
        contextUsed: contextSnapshot,
        suggestions,
        followUpQuestions: suggestions.slice(0, 3),
        confidence: calibratedConfidence,
        ...structuredResponseFields,
        proactiveSuggestions:
          proactiveSuggestions.length > 0 ? proactiveSuggestions : undefined,
        explanation: explanation ?? undefined,
        knowledgeGap,
        genomeInsights: genomeContext
          ? {
              dnaScores: genomeContext.dnaScores,
              stage: genomeContext.genomeStage,
              topRecommendation: rankedRecommendations[0] ?? null,
              urgentSignals: genomeContext.signals.filter(
                (s: any) => s.severity === 'critical' || s.severity === 'high',
              ),
              proactiveSuggestions: proactiveSuggestions.slice(0, 3),
            }
          : undefined,
      } as CortexResponse;
    } catch (error: any) {
      this.host.logger.error(
        `[processQuery][${correlationId}] Failed: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );

      await this.host.logEvent(correlationId, 'PROCESS_QUERY_ERROR', {
        error: error instanceof Error ? error.message : String(error),
        businessId: query.businessId,
        userId: query.userId,
      });

      throw new ServiceUnavailableException(
        `KEY Cortex reasoning failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }
}
