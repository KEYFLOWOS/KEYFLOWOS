import { logNonFatalError } from '../../core/observability/non-fatal-error';
import { Injectable, NotFoundException, Logger, Inject, Optional } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { RedisService } from '../../core/redis/redis.service';
import { AiUsageService } from '../ai/ai-usage.service';

// ── Genome Integration Layer v3 (optional — services may not exist yet) ──
import { KeyCortexGenomeBridgeService } from './key-cortex-genome-bridge.service';
import { KeyCortexEventService } from './key-cortex-event.service';
import { isMoneyLabel, proposalTextStatesMoney } from '../business-genome/key-genome/genome-finance-scope';

import { EvolutionGenomeSyncDelegate } from './evolution/genome-sync.delegate';
import { EvolutionGenomeAdaptationDelegate } from './evolution/genome-adaptation.delegate';
import { EvolutionTrendsAndPromptsDelegate } from './evolution/trends-and-prompts.delegate';
import type {
  DecisionExplanation,
  DetectedPattern,
  InteractionPayload,
  LearningReport,
  UnifiedReport,
  UserPreferenceProfile,
} from './evolution/evolution.types';

export type {
  DecisionExplanation,
  DetectedPattern,
  GenomeDnaChange,
  InteractionPayload,
  LearningReport,
  RecommendationOutcome,
  UnifiedReport,
  UserPreferenceProfile,
} from './evolution/evolution.types';

// ---------------------------------------------------------------------------
// KeyCortexEvolutionService
// ---------------------------------------------------------------------------

/**
 * KeyCortexEvolutionService — KEY's self-evolution and learning engine.
 *
 * Responsibilities:
 * - Track every KEY interaction (queries, recommendations, outcomes)
 * - Learn user preferences from interaction history
 * - Detect business patterns using AI-driven time-series analysis
 * - Generate weekly learning reports
 * - Explain individual recommendation decisions
 *
 * v3 GENOME-EVOLUTION MERGE:
 * - Sync KEY's learned preferences with genome DNA
 * - Report detected patterns to genome as signals
 * - Influence genome DNA based on KEY's observations
 * - Adapt KEY's behavior based on genome DNA scores
 * - Generate unified KEY+Genome learning reports
 * - Bidirectional learning loop between KEY and genome
 *
 * This is the "neuroplasticity" layer of KEY — it ensures the system
 * gets smarter, more personalised, and more accurate over time.
 * v3 makes it genome-aware, so KEY's learning feeds genome evolution
 * and genome evolution feeds KEY's adaptation.
 */
@Injectable()
export class KeyCortexEvolutionService {
  private readonly logger = new Logger(KeyCortexEvolutionService.name);

  private readonly genomeSyncDelegate: EvolutionGenomeSyncDelegate;
  private readonly genomeAdaptationDelegate: EvolutionGenomeAdaptationDelegate;
  private readonly trendsDelegate: EvolutionTrendsAndPromptsDelegate;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly aiUsage: AiUsageService,

    // ── v3 Genome Integration Layer (optional — graceful degradation) ──
    @Optional()
    @Inject(KeyCortexGenomeBridgeService)
    private readonly genomeBridgeService?: KeyCortexGenomeBridgeService,
    @Optional()
    @Inject(KeyCortexEventService)
    private readonly eventService?: KeyCortexEventService,
  ) {
    this.genomeSyncDelegate = new EvolutionGenomeSyncDelegate(
      this.prisma,
      this.redis,
      this.aiUsage,
      this.logger,
      (businessId) => this.detectPatterns(businessId),
      (businessId) => this.generateLearningReport(businessId),
      this.genomeBridgeService,
      this.eventService,
    );
    this.genomeAdaptationDelegate = new EvolutionGenomeAdaptationDelegate(
      this.prisma,
      this.redis,
      this.logger,
      this.genomeBridgeService,
      this.eventService,
    );
    this.trendsDelegate = new EvolutionTrendsAndPromptsDelegate(this.prisma);
  }
  // ========================================================================
  // 1. Interaction Tracking (preserved)
  // ========================================================================

  /**
   * Track every KEY interaction in the evolution log.
   * Records what was asked, what KEY recommended, whether the user
   * acted on it, and what the outcome was.
   *
   * @param interaction  The interaction payload
   * @param businessId   Tenant-scoped business identifier
   * @param userId       The user who interacted with KEY
   * @returns            The created evolution log entry
   */
  async trackInteraction(
    interaction: InteractionPayload,
    businessId: string,
    userId: string,
  ): Promise<{
    id: string;
    query: string;
    recommendation: string;
    userAction: string;
    outcome: string | null;
    createdAt: Date;
  }> {
    this.logger.debug(
      `Tracking interaction: user=${userId}, action=${interaction.userAction}, type=${interaction.recommendationType}`,
    );

    const entry = await (this.prisma.client as any).keyEvolutionLog.create({
      data: {
        businessId,
        userId,
        query: interaction.query,
        recommendation: interaction.recommendation,
        recommendationType: interaction.recommendationType,
        userAction: interaction.userAction,
        outcome: interaction.outcome ?? null,
        outcomeValue: interaction.outcomeValue ?? null,
        metadata: interaction.metadata ? JSON.stringify(interaction.metadata) : null,
      },
    });

    // Update real-time interaction counters in Redis
    const redisKey = `evolution:interactions:${businessId}:${userId}`;
    const existing = await this.redis.getJson<{ count: number; lastAction: string }>(redisKey);
    await this.redis.setJson(
      redisKey,
      {
        count: (existing?.count ?? 0) + 1,
        lastAction: interaction.userAction,
        lastRecommendationType: interaction.recommendationType,
        updatedAt: new Date().toISOString(),
      },
      86400, // TTL: 24 hours
    );

    // Invalidate cached preference profile so it will be recomputed
    await this.redis.del(`evolution:preferences:${businessId}:${userId}`);

    this.logger.debug(
      `Interaction logged: id=${entry.id}, userAction=${entry.userAction}`,
    );

    return {
      id: entry.id,
      query: entry.query,
      recommendation: entry.recommendation,
      userAction: entry.userAction,
      outcome: entry.outcome,
      createdAt: entry.createdAt,
    };
  }

  // ========================================================================
  // 2. Preference Learning (preserved)
  // ========================================================================

  /**
   * Analyse a user's interaction history and extract their preference profile.
   * Detects response-length preference, recommendation-type affinities,
   * peak activity times, and communication style.
   *
   * Results are cached in Redis and persisted in Prisma.
   *
   * @param businessId  Tenant-scoped business identifier
   * @param userId      The user to learn preferences for
   * @returns           The computed preference profile
   */
  async learnPreferences(
    businessId: string,
    userId: string,
  ): Promise<UserPreferenceProfile> {
    // Check Redis cache first
    const cacheKey = `evolution:preferences:${businessId}:${userId}`;
    const cached = await this.redis.getJson<UserPreferenceProfile>(cacheKey);
    if (cached) {
      this.logger.debug(`Preference profile cache hit for user=${userId}`);
      return cached;
    }

    this.logger.debug(`Learning preferences for user=${userId}, business=${businessId}`);

    // Pull the last 90 days of interactions for this user
    const since = new Date();
    since.setDate(since.getDate() - 90);

    const interactions = await (this.prisma.client as any).keyEvolutionLog.findMany({
      where: {
        businessId,
        userId,
        createdAt: { gte: since },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    if (interactions.length === 0) {
      this.logger.debug(`No interactions found for user=${userId}, returning defaults`);
      const defaultProfile: UserPreferenceProfile = {
        userId,
        businessId,
        responseLength: 'medium',
        preferredTone: 'professional',
        activeRecommendationTypes: [],
        ignoredRecommendationTypes: [],
        peakActivityHours: [9, 10, 11, 14, 15, 16],
        preferredCommunicationStyle: 'concise',
        acceptanceRate: 0,
        totalInteractions: 0,
        lastUpdated: new Date(),
      };
      await this.persistPreferenceProfile(defaultProfile);
      await this.redis.setJson(cacheKey, defaultProfile, 3600);
      return defaultProfile;
    }

    // Use AI to analyse interaction patterns and extract preferences
    const analysisPrompt = this.buildPreferenceAnalysisPrompt(interactions);

    const response = await this.aiUsage.trackAndComplete(businessId, undefined, 'pattern_detect', {
      taskCategory: 'analysis',
      messages: [
        {
          role: 'system',
          content:
            'You are a user-preference analyst. Analyse the interaction history and extract a structured preference profile. Respond ONLY with valid JSON.',
        },
        { role: 'user', content: analysisPrompt },
      ],
      maxTokens: 800,
      temperature: 0.3,
    });

    const aiProfile = this.safeParseJson<{
      responseLength?: 'short' | 'medium' | 'long';
      preferredTone?: string;
      activeRecommendationTypes?: string[];
      ignoredRecommendationTypes?: string[];
      peakActivityHours?: number[];
      preferredCommunicationStyle?: string;
    }>(response.content ?? '{}');

    // Compute acceptance rate from raw data
    const acceptedCount = interactions.filter((i: any) => i.userAction === 'accepted').length;
    const totalWithAction = interactions.filter((i: any) => i.userAction !== 'ignored').length;
    const acceptanceRate = totalWithAction > 0 ? acceptedCount / totalWithAction : 0;

    // Derive peak activity hours from interaction timestamps
    const hourCounts = new Array(24).fill(0);
    for (const interaction of interactions) {
      const hour = new Date(interaction.createdAt).getHours();
      hourCounts[hour]++;
    }
    const peakHours = hourCounts
      .map((count: any, hour: any) => ({ count, hour }))
      .sort((a: any, b: any) => b.count - a.count)
      .slice(0, 6)
      .map((h: any) => h.hour)
      .sort((a: any, b: any) => a - b);

    // Derive recommendation-type affinities
    const typeStats: Record<string, { accepted: number; rejected: number; ignored: number }> = {};
    for (const interaction of interactions) {
      const type = interaction.recommendationType;
      if (!typeStats[type]) {
        typeStats[type] = { accepted: 0, rejected: 0, ignored: 0 };
      }
      typeStats[type][interaction.userAction as 'accepted' | 'rejected' | 'ignored']++;
    }

    const activeTypes = Object.entries(typeStats)
      .filter(([, stats]) => stats.accepted > stats.rejected)
      .map(([type]) => type);

    const ignoredTypes = Object.entries(typeStats)
      .filter(([, stats]) => stats.ignored > stats.accepted + stats.rejected)
      .map(([type]) => type);

    const profile: UserPreferenceProfile = {
      userId,
      businessId,
      responseLength: aiProfile.responseLength ?? 'medium',
      preferredTone: aiProfile.preferredTone ?? 'professional',
      activeRecommendationTypes: activeTypes.length > 0 ? activeTypes : Object.keys(typeStats),
      ignoredRecommendationTypes: ignoredTypes,
      peakActivityHours: peakHours.length > 0 ? peakHours : [9, 10, 11, 14, 15, 16],
      preferredCommunicationStyle: aiProfile.preferredCommunicationStyle ?? 'concise',
      acceptanceRate: Math.round(acceptanceRate * 100) / 100,
      totalInteractions: interactions.length,
      lastUpdated: new Date(),
    };

    // Persist to Prisma and cache in Redis
    await this.persistPreferenceProfile(profile);
    await this.redis.setJson(cacheKey, profile, 3600);

    this.logger.log(
      `Preference profile learned for user=${userId}: ${profile.totalInteractions} interactions, ${Math.round(profile.acceptanceRate * 100)}% acceptance`,
    );

    return profile;
  }

  // ========================================================================
  // 3. Pattern Detection (preserved)
  // ========================================================================

  /**
   * Scan business activity over time and detect patterns using AI.
   * Detects revenue peaks, conversion drops, support ticket spikes,
   * and other business-relevant patterns.
   *
   * @param businessId  Tenant-scoped business identifier
   * @returns           Array of detected patterns with confidence scores
   */
  async detectPatterns(businessId: string): Promise<DetectedPattern[]> {
    this.logger.debug(`Detecting patterns for business=${businessId}`);

    // Gather the last 90 days of evolution logs
    const since = new Date();
    since.setDate(since.getDate() - 90);

    const interactions = await (this.prisma.client as any).keyEvolutionLog.findMany({
      where: {
        businessId,
        createdAt: { gte: since },
      },
      orderBy: { createdAt: 'asc' },
      take: 1000,
    });

    // Gather business activity data from related tables
    const [
      invoiceTrends,
      contactTrends,
      supportTrends,
    ] = await Promise.all([
      this.getInvoiceTrends(businessId, since),
      this.getContactTrends(businessId, since),
      this.getSupportTrends(businessId, since),
    ]);

    // Build the pattern-detection prompt with time-series data
    const timeSeriesData = this.buildTimeSeriesPayload(
      interactions,
      invoiceTrends,
      contactTrends,
      supportTrends,
    );

    const response = await this.aiUsage.trackAndComplete(businessId, undefined, 'pattern_detect', {
      taskCategory: 'analysis',
      messages: [
        {
          role: 'system',
          content: `You are a business-pattern detection engine. Analyse the provided time-series data and detect meaningful business patterns.

Respond ONLY with a JSON array of patterns in this exact shape:
[
  {
    "type": "revenue" | "conversion" | "support" | "engagement" | "anomaly",
    "description": "Human-readable pattern description (e.g., 'Revenue peaks on Thursdays')",
    "confidence": 0.0-1.0,
    "dataPoints": number,
    "recommendation": "What KEY should do about this pattern",
    "severity": "low" | "medium" | "high"
  }
]`,
        },
        { role: 'user', content: timeSeriesData },
      ],
      maxTokens: 1500,
      temperature: 0.4,
    });

    const rawPatterns = this.safeParseJson<DetectedPattern[]>(response.content ?? '[]');

    // Assign stable IDs and validate
    const patterns: DetectedPattern[] = rawPatterns.map((p: any, idx: any) => ({
      ...p,
      id: `pattern-${businessId}-${Date.now()}-${idx}`,
      timeRange: { start: since, end: new Date() },
      confidence: Math.max(0, Math.min(1, p.confidence ?? 0.5)),
      dataPoints: p.dataPoints ?? interactions.length,
    }));

    // Cache detected patterns in Redis
    await this.redis.setJson(
      `evolution:patterns:${businessId}`,
      patterns,
      86400,
    );

    this.logger.log(
      `Detected ${patterns.length} patterns for business=${businessId}`,
    );

    return patterns;
  }

  // ========================================================================
  // 4. Learning Report Generation (preserved)
  // ========================================================================

  /**
   * Generate a weekly learning report for a business.
   * Creates a narrative like "I learned 12 new things about your
   * business this week" with stats, patterns, and highlights.
   *
   * @param businessId  Tenant-scoped business identifier
   * @returns           Structured weekly learning report
   */
  async generateLearningReport(businessId: string): Promise<LearningReport> {
    this.logger.debug(`Generating learning report for business=${businessId}`);

    // Define the current week range (Monday to Sunday)
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 = Sunday
    const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - daysSinceMonday);
    weekStart.setHours(0, 0, 0, 0);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    const weekOf = weekStart.toISOString().split('T')[0];

    // Check cache
    const cacheKey = `evolution:report:${businessId}:${weekOf}`;
    const cached = await this.redis.getJson<LearningReport>(cacheKey);
    if (cached) {
      return cached;
    }

    // Gather this week's interactions
    const thisWeekInteractions = await (this.prisma.client as any).keyEvolutionLog.findMany({
      where: {
        businessId,
        createdAt: { gte: weekStart, lte: weekEnd },
      },
    });

    // Gather last week's interactions for comparison
    const lastWeekStart = new Date(weekStart);
    lastWeekStart.setDate(lastWeekStart.getDate() - 7);
    const lastWeekEnd = new Date(weekEnd);
    lastWeekEnd.setDate(lastWeekEnd.getDate() - 7);

    const lastWeekInteractions = await (this.prisma.client as any).keyEvolutionLog.findMany({
      where: {
        businessId,
        createdAt: { gte: lastWeekStart, lte: lastWeekEnd },
      },
    });

    // Compute stats
    const thisWeekAccepted = thisWeekInteractions.filter((i: any) => i.userAction === 'accepted').length;
    const thisWeekTotal = thisWeekInteractions.filter((i: any) => i.userAction !== 'ignored').length;
    const thisWeekRate = thisWeekTotal > 0 ? thisWeekAccepted / thisWeekTotal : 0;

    const lastWeekAccepted = lastWeekInteractions.filter((i: any) => i.userAction === 'accepted').length;
    const lastWeekTotal = lastWeekInteractions.filter((i: any) => i.userAction !== 'ignored').length;
    const lastWeekRate = lastWeekTotal > 0 ? lastWeekAccepted / lastWeekTotal : 0;

    const newPatterns = await this.detectPatterns(businessId);
    const recentPatterns = newPatterns.filter((p: any) => p.confidence > 0.7 && p.severity !== 'low',
    );

    // Pull tuning history for the week
    const tuningLogs = await (this.prisma.client as any).keyTuningLog.findMany({
      where: {
        businessId,
        createdAt: { gte: weekStart, lte: weekEnd },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    const totalAdjustments = tuningLogs.reduce((sum: any, log: any) => {
        try {
          const adj = JSON.parse(log.adjustments);
          return sum + (Array.isArray(adj) ? adj.length : 0);
        } catch (__nfErr) { logNonFatalError('key-cortex-evolution.service', __nfErr);
          return sum;
        }
      },
      0,
    );

    // Use AI to generate a narrative
    const narrativePrompt = `Generate a friendly, first-person weekly learning report for an AI assistant named KEY.

Week of ${weekOf}

Stats:
- Total interactions this week: ${thisWeekInteractions.length}
- Recommendation acceptance rate this week: ${Math.round(thisWeekRate * 100)}%
- Acceptance rate last week: ${Math.round(lastWeekRate * 100)}%
- New patterns detected: ${recentPatterns.length}
- Behaviour adjustments made: ${totalAdjustments}

Patterns detected:
${recentPatterns.map((p: any) => `- ${p.description} (confidence: ${Math.round(p.confidence * 100)}%)`).join('\n')}

Write 3-4 engaging paragraphs as if KEY is speaking directly to the business owner. Be warm, insightful, and specific. Mention concrete improvements.`;

    const narrativeResponse = await this.aiUsage.trackAndComplete(businessId, undefined, 'synthesis-report', {
      taskCategory: 'content-generation',
      messages: [
        {
          role: 'system',
          content:
            'You are KEY, an AI business partner. Write a warm, engaging weekly learning report in first person. Be specific, insightful, and concise.',
        },
        { role: 'user', content: narrativePrompt },
      ],
      maxTokens: 800,
      temperature: 0.7,
    });

    const narrative =
      narrativeResponse.content?.trim() ??
      `This week I processed ${thisWeekInteractions.length} interactions. Your recommendation acceptance rate is ${Math.round(thisWeekRate * 100)}%. I detected ${recentPatterns.length} new patterns and made ${totalAdjustments} adjustments to improve my recommendations.`;

    // Build highlights
    const highlights: string[] = [];
    if (thisWeekRate > lastWeekRate) {
      highlights.push(
        `Recommendation acceptance rate improved from ${Math.round(lastWeekRate * 100)}% to ${Math.round(thisWeekRate * 100)}%`,
      );
    }
    if (recentPatterns.length > 0) {
      highlights.push(`Detected ${recentPatterns.length} new business patterns`);
    }
    if (totalAdjustments > 0) {
      highlights.push(`Made ${totalAdjustments} self-tuning adjustments`);
    }
    if (thisWeekInteractions.length > 0) {
      highlights.push(`Processed ${thisWeekInteractions.length} interactions this week`);
    }

    const report: LearningReport = {
      businessId,
      weekOf,
      narrative,
      stats: {
        newThingsLearned: thisWeekInteractions.length,
        recommendationAcceptanceRate: Math.round(thisWeekRate * 100) / 100,
        previousAcceptanceRate: Math.round(lastWeekRate * 100) / 100,
        newPatternsDetected: recentPatterns.length,
        adjustmentsMade: totalAdjustments,
        totalInteractions: thisWeekInteractions.length,
      },
      patterns: recentPatterns,
      highlights,
    };

    // Cache the report
    await this.redis.setJson(cacheKey, report, 604800); // TTL: 7 days

    this.logger.log(`Learning report generated for business=${businessId}, weekOf=${weekOf}`);

    return report;
  }

  // ========================================================================
  // 5. Decision Explanation (preserved)
  // ========================================================================

  /**
   * Given a decision ID (evolution log entry), explain why KEY made
   * that recommendation. Shows the data, patterns, and reasoning
   * that led to the decision.
   *
   * @param decisionId  The keyEvolutionLog entry ID
   * @returns           Human-readable explanation of the decision
   */
  async explainDecision(
    decisionId: string,
    businessId?: string,
    // D-235: no reader given is a reader without revenue read, with no user and no owner view (fails closed).
    reader: { readsRevenue: boolean; userId?: string; ownerView?: boolean } = { readsRevenue: false },
  ): Promise<DecisionExplanation> {
    this.logger.debug(`Explaining decision: ${decisionId}`);
    // FU-KEY-GENOME-READS-RESIDUAL (D-235): the decision is read in the business the route names (it was read by id
    // alone, bound only by the tenant extension), and a finance or sales decision does not exist for a reader without
    // revenue read: nothing about it is sent to the model or answered.
    if (!businessId) throw new NotFoundException('Decision not found');
    const decision = await (this.prisma.client as any).keyEvolutionLog.findFirst({
      where: { id: decisionId, businessId },
    });
    if (!decision) throw new NotFoundException('Decision not found');
    // Round 2 (security MAJOR-3): a decision is one user's KEY turn; it is explained to that user, or to an owner (or a
    // platform admin), never to another member. The business's patterns (drawn from every user) only to an owner.
    const ownerView = reader.ownerView === true;
    if (!ownerView && (!reader.userId || decision.userId !== reader.userId)) throw new NotFoundException('Decision not found');
    const statesMoney = (...texts: unknown[]) => texts.some((t) => typeof t === 'string' && (proposalTextStatesMoney(t) || isMoneyLabel(t)));
    const readsRevenue = reader.readsRevenue === true;
    if (!readsRevenue && statesMoney(decision.query, decision.recommendation, decision.recommendationType, decision.outcome)) {
      throw new NotFoundException('Decision not found');
    }

    // Gather related context
    const relatedAll = await (this.prisma.client as any).keyEvolutionLog.findMany({
      where: {
        businessId: decision.businessId,
        userId: decision.userId,
        recommendationType: decision.recommendationType,
        createdAt: {
          gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const relatedDecisions = readsRevenue
      ? relatedAll
      : relatedAll.filter((d: any) => !statesMoney(d.query, d.recommendation, d.recommendationType, d.outcome));

    // Fetch detected patterns for this business (the reader's money patterns are withheld, D-235)
    const patternsAll = await this.redis.getJson<DetectedPattern[]>(
      `evolution:patterns:${decision.businessId}`,
    );
    const patterns = !ownerView ? [] : readsRevenue ? patternsAll : (patternsAll ?? []).filter((p: any) => !statesMoney(p?.description, p?.type));

    const relevantPatterns =
      patterns?.filter((p: any) =>
        decision.recommendation.toLowerCase().includes(p.type),
      ) ?? [];

    // Use AI to generate a human-readable explanation
    const explanationResponse = await this.aiUsage.trackAndComplete(decision.businessId, undefined, 'reasoning_engine', {
      taskCategory: 'reasoning',
      messages: [
        {
          role: 'system',
          content: `You are KEY's decision-explanation engine. Given a recommendation, explain clearly and concisely why it was made. Be transparent about the data and reasoning. Respond ONLY with valid JSON in this exact shape:
{
  "reasoning": "Clear 2-3 sentence explanation of why this recommendation was made",
  "dataUsed": [
    { "source": "source name", "value": "relevant data point" }
  ],
  "patternsConsidered": ["pattern descriptions"],
  "confidence": 0.0-1.0,
  "alternativeRecommendations": ["what else could have been recommended"]
}`,
        },
        {
          role: 'user',
          content: `Decision to explain:
- User query: "${decision.query}"
- Recommendation: "${decision.recommendation}"
- Recommendation type: ${decision.recommendationType}
- User action: ${decision.userAction}
- Outcome: ${decision.outcome ?? 'N/A'}

Related context (${relatedDecisions.length} similar decisions in last 30 days):
${relatedDecisions.map((d: any) => `- ${d.query} -> ${d.userAction}`).join('\n')}

Relevant patterns:
${relevantPatterns.map((p: any) => `- ${p.description} (${p.type}, confidence: ${Math.round(p.confidence * 100)}%)`).join('\n') || 'None cached'}`,
        },
      ],
      maxTokens: 800,
      temperature: 0.4,
    });

    const explanation = this.safeParseJson<{
      reasoning: string;
      dataUsed: Array<{ source: string; value: string }>;
      patternsConsidered: string[];
      confidence: number;
      alternativeRecommendations: string[];
    }>(explanationResponse.content ?? '{}');

    const result: DecisionExplanation = {
      decisionId,
      timestamp: decision.createdAt,
      recommendation: decision.recommendation,
      reasoning:
        explanation.reasoning ??
        `KEY recommended "${decision.recommendation}" in response to "${decision.query}" based on historical patterns for ${decision.recommendationType} recommendations.`,
      dataUsed: explanation.dataUsed ?? [
        { source: 'interaction_history', value: `${relatedDecisions.length} similar decisions` },
      ],
      patternsConsidered: explanation.patternsConsidered ??
        relevantPatterns.map((p: any) => p.description),
      confidence: Math.max(0, Math.min(1, explanation.confidence ?? 0.7)),
      alternativeRecommendations: explanation.alternativeRecommendations ?? [],
    };

    this.logger.debug(`Decision explanation generated for ${decisionId}`);

    return result;
  }

  // ========================================================================
  // 6. v3 NEW METHODS — Genome-Evolution Integration
  // ========================================================================


  // ========================================================================
  // 6. Genome-Evolution Bidirectional Sync & Adaptation (Delegated)
  // ========================================================================

  async syncWithGenome(businessId: string): Promise<void> {
    return this.genomeSyncDelegate.syncWithGenome(businessId);
  }

  async reportPatternToGenome(
    businessId: string,
    pattern: DetectedPattern,
  ): Promise<void> {
    return this.genomeSyncDelegate.reportPatternToGenome(businessId, pattern);
  }

  async getGenomeLearningReport(businessId: string): Promise<UnifiedReport> {
    return this.genomeSyncDelegate.getGenomeLearningReport(businessId);
  }

  async influenceGenomeDna(
    businessId: string,
    section: string,
    adjustment: Record<string, unknown>,
  ): Promise<string> {
    return this.genomeAdaptationDelegate.influenceGenomeDna(businessId, section, adjustment);
  }

  async adaptFromGenome(businessId: string): Promise<void> {
    return this.genomeAdaptationDelegate.adaptFromGenome(businessId);
  }

  // ========================================================================
  // Private Helpers (preserved)
  // ========================================================================

  /**
   * Persist a preference profile to Prisma.
   */
  private async persistPreferenceProfile(
    profile: UserPreferenceProfile,
  ): Promise<void> {
    await (this.prisma.client as any).keyUserPreferences.upsert({
      where: {
        businessId_userId: {
          businessId: profile.businessId,
          userId: profile.userId,
        },
      },
      create: {
        businessId: profile.businessId,
        userId: profile.userId,
        responseLength: profile.responseLength,
        preferredTone: profile.preferredTone,
        activeRecommendationTypes: JSON.stringify(profile.activeRecommendationTypes),
        ignoredRecommendationTypes: JSON.stringify(profile.ignoredRecommendationTypes),
        peakActivityHours: JSON.stringify(profile.peakActivityHours),
        preferredCommunicationStyle: profile.preferredCommunicationStyle,
        acceptanceRate: profile.acceptanceRate,
        totalInteractions: profile.totalInteractions,
      },
      update: {
        responseLength: profile.responseLength,
        preferredTone: profile.preferredTone,
        activeRecommendationTypes: JSON.stringify(profile.activeRecommendationTypes),
        ignoredRecommendationTypes: JSON.stringify(profile.ignoredRecommendationTypes),
        peakActivityHours: JSON.stringify(profile.peakActivityHours),
        preferredCommunicationStyle: profile.preferredCommunicationStyle,
        acceptanceRate: profile.acceptanceRate,
        totalInteractions: profile.totalInteractions,
        lastUpdated: new Date(),
      },
    });
  }


  private buildPreferenceAnalysisPrompt(
    interactions: Array<{
      query: string;
      recommendation: string;
      recommendationType: string;
      userAction: string;
      createdAt: Date;
    }>,
  ): string {
    return this.trendsDelegate.buildPreferenceAnalysisPrompt(interactions);
  }

  private buildTimeSeriesPayload(
    interactions: Array<{ userAction: string; recommendationType: string; createdAt: Date; outcomeValue: number | null }>,
    invoiceTrends: Array<{ date: string; count: number; total: number }>,
    contactTrends: Array<{ date: string; count: number }>,
    supportTrends: Array<{ date: string; count: number }>,
  ): string {
    return this.trendsDelegate.buildTimeSeriesPayload(
      interactions,
      invoiceTrends,
      contactTrends,
      supportTrends,
    );
  }

  private getInvoiceTrends(
    businessId: string,
    since: Date,
  ): Promise<Array<{ date: string; count: number; total: number }>> {
    return this.trendsDelegate.getInvoiceTrends(businessId, since);
  }

  private getContactTrends(
    businessId: string,
    since: Date,
  ): Promise<Array<{ date: string; count: number }>> {
    return this.trendsDelegate.getContactTrends(businessId, since);
  }

  private getSupportTrends(
    businessId: string,
    since: Date,
  ): Promise<Array<{ date: string; count: number }>> {
    return this.trendsDelegate.getSupportTrends(businessId, since);
  }

  /**
   * Safely parse JSON with a fallback value.
   */
  private safeParseJson<T>(json: string): T {
    try {
      return JSON.parse(json) as T;
    } catch (__nfErr) { logNonFatalError('key-cortex-evolution.service', __nfErr);
      return {} as T;
    }
  }
}
