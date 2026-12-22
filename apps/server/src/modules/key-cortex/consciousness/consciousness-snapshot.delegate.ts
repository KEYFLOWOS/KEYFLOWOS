import { Logger } from '@nestjs/common';
import { KeyCortexEventService } from '../key-cortex-event.service';
import { KeyCortexMetacognitionService } from '../key-cortex-metacognition.service';
import { BusinessEventType } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { KeyCortexGenomeBridgeService } from '../key-cortex-genome-bridge.service';
import { KeyCortexTemporalReasoningService } from '../key-cortex-temporal-reasoning.service';
import { KeyCortexReflectionService } from '../key-cortex-reflection.service';
import { KeyCortexIntuitionService } from '../key-cortex-intuition.service';
import { isMoneyLabel, proposalTextStatesMoney } from '../../business-genome/key-genome/genome-finance-scope';
import { genomeRecommendationsForReader } from '../genome-context-for-reader';
import {
  ConsciousnessSnapshot,
  ConsciousProcessLog,
  ConsciousResponse,
  EmotionalState,
  MindState,
  ReasoningMode,
  ReflectionInsight,
  SelfModel,
} from '../key-cortex-consciousness.types';

/**
 * Snapshot telemetry & business health metric helpers for Layer 9 Consciousness.
 */
export class ConsciousnessSnapshotDelegate {
  constructor(
    private readonly eventService: KeyCortexEventService,
    private readonly metacognition: KeyCortexMetacognitionService,
    private readonly genomeBridge: KeyCortexGenomeBridgeService,
    private readonly temporal: KeyCortexTemporalReasoningService,
    private readonly reflection: KeyCortexReflectionService,
    private readonly intuition: KeyCortexIntuitionService,
    private readonly prisma: PrismaService,
    private readonly snapshotCache: Map<string, ConsciousnessSnapshot>,
    private readonly activeGoalsCache: Map<string, string[]>,
    private readonly processLogBuffer: Map<string, ConsciousProcessLog[]>,
    private readonly logger: Logger,
  ) {}

  async getConsciousnessSnapshot(
    businessId: string,
  ): Promise<ConsciousnessSnapshot> {
    const cached = this.snapshotCache.get(businessId);
    if (cached && Date.now() - cached.timestamp.getTime() < 30000) {
      // Cache valid for 30 seconds
      return cached;
    }

    this.logger.debug(
      `[Consciousness] Building fresh snapshot for ${businessId}`,
    );

    // Gather state from all layers in parallel
    const [emotionalState, selfModel, temporalContext] = await Promise.all([
      // Emotion: detect from recent activity
      this.detectCurrentEmotion(businessId),
      // Metacognition: full self-model
      this.metacognition.buildSelfModel(businessId),
      // Temporal: current context
      this.temporal.getTemporalContext(businessId),
    ]);

    // Determine current mind state
    const mindState: MindState =
      cached?.mindState ??
      (await this.inferMindStateFromActivity(businessId));

    // Get recent insights from reflection
    const recentInsights: ReflectionInsight[] = [];
    try {
      const lastReflection =
        await this.reflection.getLastReflectionSession(businessId);
      if (lastReflection) {
        recentInsights.push(...lastReflection.insights.slice(0, 5));
      }
    } catch (err) { this.logger.warn(`[key-cortex-consciousness.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      // Reflection service may not have data yet
    }

    // Get active goals
    const activeGoals = await this.getActiveGoals(businessId);

    const snapshot: ConsciousnessSnapshot = {
      mindState,
      emotionalState,
      reasoningMode: this.selectDominantReasoningMode(selfModel),
      metacognition: selfModel,
      recentInsights,
      activeGoals,
      awareness: {
        businessHealth: await this.computeBusinessHealth(businessId),
        userMood: emotionalState.primary,
        pendingTasks: await this.countPendingTasks(businessId),
        unreadAlerts: await this.countUnreadAlerts(businessId),
        genomeStage: await this.getGenomeStage(businessId),
      },
      timestamp: new Date(),
    };

    this.snapshotCache.set(businessId, snapshot);
    return snapshot;
  }

  // ═══════════════════════════════════════════════════════════════
  //  ACTIVE GOALS
  // ═══════════════════════════════════════════════════════════════

  /**
   * Get KEY's current active goals for a business.
   *
   * Goals are derived from three sources:
   *   1. Genome recommendations (highest priority)
   *   2. Explicit user requests
   *   3. Proactive triggers (anomalies, opportunities)
   */
  // FU-KEY-GENOME-READS-RESIDUAL (D-235): the goals a reader may see: no finance or sales recommendation, no money
  // request, no weak signal that states money for a reader without revenue read; no reader given fails closed. Cached
  // per reader sight, so one reader's goals are never served to another.
  async getActiveGoals(businessId: string, readsRevenue = false): Promise<string[]> {
    const cacheKey = readsRevenue ? businessId : `${businessId}:noRevenue`;
    const cached = this.activeGoalsCache.get(cacheKey);
    if (cached) return cached;
    const hidden = (text: unknown) => !readsRevenue && typeof text === 'string' && (proposalTextStatesMoney(text) || isMoneyLabel(text));

    const goals: string[] = [];

    // ── 1. Genome-derived goals ─────────────────────────────────
    try {
      // getGenomeState does not exist; ranked recommendations are their own API.
      // Round 2 (correctness minor 2): a reader without revenue read is read with headroom before five are taken.
      const genomeState = await this.genomeBridge.getRankedRecommendations(businessId, readsRevenue ? undefined : 50);
      if (genomeState) {
        // Round 4 (security NIT-2): projected and ordered as the reader's recommendations are (genomeRecommendationsForReader),
        // not in the money-weighted rank.
        const visible = readsRevenue
          ? genomeState
          : genomeRecommendationsForReader(genomeState.map((rec: any) => ({ ...rec, category: rec?.domain ?? rec?.category ?? null })), false);
        for (const rec of visible.slice(0, 5)) {
          const r = rec as unknown as { title?: string; recommendation?: string };
          const label = typeof rec === 'string' ? rec : r.title ?? r.recommendation ?? 'Genome recommendation';
          if (!hidden(label)) goals.push(`[Genome] ${label}`);
        }
      }
    } catch (err) { this.logger.warn(`[key-cortex-consciousness.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      // Genome bridge may not be available
    }

    // ── 2. Recent user-requested actions ────────────────────────
    const userEvents = await this.eventService.getEvents(businessId, {
      type: BusinessEventType.RECOMMENDATION_OFFERED,
      limit: 20,
    });
    const userRequests = userEvents
      .filter((e) => {
        const payload = e.metadata as Record<string, unknown>;
        return (payload.acted as boolean) === false && !hidden(payload.recommendation); // pending, and visible (D-235)
      })
      .map((e) => {
        const payload = e.metadata as Record<string, unknown>;
        return `[User] ${(payload.recommendation as string) ?? 'Pending request'}`;
      });
    goals.push(...userRequests.slice(0, 3));

    // ── 3. Proactive triggers ───────────────────────────────────
    try {
      const weakSignals = await this.intuition.detectWeakSignals(businessId);
      const highImpactSignals = weakSignals.filter(
        // Round 3 (security MINOR-3): judged by its sources too (revenue_data ...), as awareness judges every value.
        (s) =>
          (s.potentialImpact === 'high' || s.potentialImpact === 'critical') &&
          !hidden(s.description) &&
          !hidden(s.recommendedInvestigation) &&
          !((s as { sources?: unknown }).sources instanceof Array && ((s as { sources?: unknown[] }).sources ?? []).some((src) => hidden(src))),
      );
      for (const signal of highImpactSignals.slice(0, 3)) {
        goals.push(
          `[Proactive] Investigate: ${signal.description} (${signal.recommendedInvestigation})`,
        );
      }
    } catch (err) { this.logger.warn(`[key-cortex-consciousness.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      // Intuition service may not have data yet
    }

    // Deduplicate and store
    const uniqueGoals = [...new Set(goals)].slice(0, 15);
    this.activeGoalsCache.set(cacheKey, uniqueGoals);

    return uniqueGoals;
  }

  // ═══════════════════════════════════════════════════════════════
  //  PROCESS LOGGING
  // ═══════════════════════════════════════════════════════════════

  /**
   * Log the full conscious process to BusinessEvent.
   *
   * Every conscious process is logged for transparency and so KEY
   * can reflect on its own cognitive patterns over time.
   */
  async logConsciousProcess(
    businessId: string,
    response: ConsciousResponse,
  ): Promise<void> {
    await this.eventService.logEvent({
      businessId,
      type: BusinessEventType.DECISION_MADE,
      module: 'key_cortex',
      source: 'consciousness_orchestrator',
      action: 'conscious_process_complete',
      payload: {
        layersUsed: [
          'L1_emotion',
          'L2_reasoning',
          'L4_intuition',
          'L5_metacognition',
          'L7_ethics',
          'L8_temporal',
        ],
        confidence: response.confidence.confidence,
        ethicalPermitted: response.ethical.permitted,
        reasoningMode: response.reasoning.bestChain.mode,
        reasoningTimeMs: response.meta.reasoningTimeMs,
        tokensUsed: response.meta.tokensUsed,
        cost: response.meta.cost,
        actionCount: response.actions.length,
        requiresApproval: response.actions.some((a) => a.requiresApproval),
      },
      genomeSignal: true,
    });
  }


  /**
   * Infer mind state from recent activity patterns.
   */
  async inferMindStateFromActivity(
    businessId: string,
  ): Promise<MindState> {
    const hour = new Date().getHours();

    if (hour >= 2 && hour <= 5) return 'dreaming';

    const recentEvents = await this.eventService.getEvents(businessId, {
      limit: 10,
    });

    if (recentEvents.length === 0) return 'reflecting';

    const lastEventTime = recentEvents[0]?.createdAt;
    if (lastEventTime) {
      const idleMinutes =
        (Date.now() - new Date(lastEventTime).getTime()) / (1000 * 60);
      if (idleMinutes > 30) return 'reflecting';
    }

    // Check for stress signals
    const stressEvents = recentEvents.filter((e) => {
      const payload = e.metadata as Record<string, unknown>;
      return (
        (payload.severity as string) === 'high' ||
        (payload.severity as string) === 'critical'
      );
    });
    if (stressEvents.length > 0) return 'alert';

    return 'active';
  }


  /**
   * Detect current emotional state from recent business activity.
   */
  async detectCurrentEmotion(
    businessId: string,
  ): Promise<EmotionalState> {
    try {
      // Get recent events to infer business "mood"
      const recentEvents = await this.eventService.getEvents(businessId, {
        limit: 20,
      });

      if (recentEvents.length === 0) {
        return {
          primary: 'calm',
          intensity: 0.3,
          confidence: 0.5,
          triggers: ['no recent activity'],
          trend: 'stable',
        };
      }

      // Count event types to infer state
      const alertCount = recentEvents.filter(
        (e) => e.eventType === BusinessEventType.ALERT_TRIGGERED,
      ).length;
      const autonomyCount = recentEvents.filter(
        (e) => e.eventType === BusinessEventType.AUTONOMY_EXERCISED,
      ).length;
      const genomeCount = recentEvents.filter(
        (e) => e.eventType === BusinessEventType.GENOME_EVOLUTION,
      ).length;

      if (alertCount >= 3) {
        return {
          primary: 'stressed',
          intensity: 0.6 + Math.min(alertCount * 0.1, 0.3),
          confidence: 0.7,
          triggers: [`${alertCount} recent alerts`],
          trend: alertCount > 5 ? 'declining' : 'stable',
        };
      }

      if (autonomyCount >= 2 && genomeCount >= 1) {
        return {
          primary: 'excited',
          intensity: 0.5,
          confidence: 0.6,
          triggers: ['autonomous actions executing', 'genome evolving'],
          trend: 'improving',
        };
      }

      return {
        primary: 'calm',
        intensity: 0.4,
        confidence: 0.8,
        triggers: ['normal business activity'],
        trend: 'stable',
      };
    } catch (err) { this.logger.warn(`[key-cortex-consciousness.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return {
        primary: 'calm',
        intensity: 0.3,
        confidence: 0.5,
        triggers: ['unable to determine'],
        trend: 'stable',
      };
    }
  }

  /**
   * Select the dominant reasoning mode from the self-model.
   */
  selectDominantReasoningMode(selfModel: SelfModel): ReasoningMode {
    // Find the capability with highest proficiency
    const reasoningCaps = selfModel.capabilities.filter((c) =>
      [
        'analytical',
        'creative',
        'critical',
        'strategic',
        'analogical',
        'counterfactual',
        'probabilistic',
      ].includes(c.name),
    );

    if (reasoningCaps.length === 0) return 'analytical';

    const best = reasoningCaps.reduce((a, b) =>
      a.proficiency > b.proficiency ? a : b,
    );
    return best.name as ReasoningMode;
  }

  /**
   * Compute overall business health score (0-100).
   */
  async computeBusinessHealth(businessId: string): Promise<number> {
    try {
      const selfModel = await this.metacognition.buildSelfModel(businessId);
      // Composite: weighted average of accuracy metrics
      const health =
        selfModel.recommendationAccuracy * 0.3 +
        selfModel.actionSuccessRate * 0.3 +
        selfModel.userApprovalRate * 0.2 +
        selfModel.predictionAccuracy * 0.2;
      return Math.round(health * 100);
    } catch (err) { this.logger.warn(`[key-cortex-consciousness.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return 50; // neutral default
    }
  }

  /**
   * Count pending tasks for a business.
   */
  async countPendingTasks(businessId: string): Promise<number> {
    try {
      const pendingEvents = await this.eventService.getEvents(businessId, {
        type: BusinessEventType.ACTION_EXECUTED,
        limit: 50,
      });
      return pendingEvents.filter((e) => {
        const payload = e.metadata as Record<string, unknown>;
        return payload.result === 'pending';
      }).length;
    } catch (err) { this.logger.warn(`[key-cortex-consciousness.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return 0;
    }
  }

  /**
   * Count unread alerts for a business.
   */
  async countUnreadAlerts(businessId: string): Promise<number> {
    try {
      const alerts = await this.eventService.getEvents(businessId, {
        type: BusinessEventType.ALERT_TRIGGERED,
        limit: 50,
      });
      return alerts.filter((e) => {
        const payload = e.metadata as Record<string, unknown>;
        return (payload.read as boolean) !== true;
      }).length;
    } catch (err) { this.logger.warn(`[key-cortex-consciousness.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return 0;
    }
  }

  /**
   * Get the current genome stage for a business.
   */
  async getGenomeStage(businessId: string): Promise<string> {
    try {
      // getGenomeState does not exist; getGenomeIntelligence carries `stage`.
      const genomeState = await this.genomeBridge.getGenomeIntelligence(businessId);
      return (genomeState?.stage as string) ?? 'initializing';
    } catch (err) { this.logger.warn(`[key-cortex-consciousness.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return 'unknown';
    }
  }

  /**
   * Update the snapshot cache for a business.
   */
  async updateSnapshotCache(
    businessId: string,
    partial: Partial<ConsciousnessSnapshot>,
  ): Promise<void> {
    const existing = this.snapshotCache.get(businessId);
    const updated: ConsciousnessSnapshot = {
      ...existing,
      ...partial,
      timestamp: new Date(),
    } as ConsciousnessSnapshot;
    this.snapshotCache.set(businessId, updated);
  }

  /**
   * Buffer a process log for a business (ring buffer, last 100).
   */
  bufferProcessLog(
    businessId: string,
    log: ConsciousProcessLog,
  ): void {
    const existing = this.processLogBuffer.get(businessId) ?? [];
    existing.push(log);
    if (existing.length > 100) existing.shift();
    this.processLogBuffer.set(businessId, existing);
  }

  // ═══════════════════════════════════════════════════════════════
  //  PRIVATE HELPERS — Utilities
  // ═══════════════════════════════════════════════════════════════
}
